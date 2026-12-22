import nodemailer from "nodemailer";
import type { ClientSession, Types } from "mongoose";
import { Notification, type INotification } from "@/models/Notification";
import { SystemSetting } from "@/models/SystemSetting";
import { Lead } from "@/models/Lead";
import { Provider } from "@/models/Provider";
import { recordAuditLog } from "./audit.service";
import { emitAdminRealtimeEvent } from "@/lib/socket";
import { SOCKET_EVENTS } from "@/constants";
import { generateReferenceCode } from "@/lib/utils";
import { AppError } from "@/middleware/error.middleware";
import { connectToDatabase } from "@/lib/mongodb";

export interface OutboxNotificationInput {
  leadId: Types.ObjectId | string;
  leadCode: string;
  providerId: Types.ObjectId | string;
  providerName: string;
  providerEmail: string;
  assignmentId?: Types.ObjectId | string | null;
  serviceName: string;
  customerName: string;
  city: string;
}

export async function createOutboxNotifications(
  items: OutboxNotificationInput[],
  session?: ClientSession | null
): Promise<INotification[]> {
  if (items.length === 0) return [];

  const docs = items.map((item) => ({
    notificationCode: generateReferenceCode("NTF"),
    leadId: item.leadId,
    providerId: item.providerId,
    assignmentId: item.assignmentId ?? null,
    type: "in_app" as const,
    channel: "in_app" as const,
    title: `New ${item.serviceName} Lead (${item.leadCode})`,
    message: `Assigned enquiry from ${item.customerName} in ${item.city} to ${item.providerName}.`,
    deliveryStatus: "pending" as const,
    retryCount: 0,
    lastError: null,
    sentAt: null,
    isRead: false,
  }));

  const created = await Notification.insertMany(docs, session ? { session } : {});
  return created as unknown as INotification[];
}

async function attemptNotificationChannelDelivery(notification: {
  _id: Types.ObjectId;
  title: string;
  message: string;
  providerEmail?: string;
}): Promise<{ delivered: boolean; error?: string }> {
  const settings = await SystemSetting.findOne({ key: "global" }).lean();

  if (settings?.simulateNotificationFailure) {
    return {
      delivered: false,
      error: "Simulated delivery failure enabled in system settings (outbox retryable).",
    };
  }

  if (settings?.simulateEmailNotifications && process.env.SMTP_HOST && notification.providerEmail) {
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: Number(process.env.SMTP_PORT || 587) === 465,
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
          : undefined,
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM || "notifications@prowider.io",
        to: notification.providerEmail,
        subject: notification.title,
        text: notification.message,
      });
    } catch (err) {
      return {
        delivered: false,
        error: err instanceof Error ? err.message : "SMTP transport failure",
      };
    }
  }

  return { delivered: true };
}

/**
 * Dispatches pending outbox notifications AFTER the database transaction commits.
 * Failures never roll back lead allocation or lose assignments.
 */
export async function dispatchNotificationsByIds(
  notificationIds: Array<Types.ObjectId | string>,
  options?: { forceFail?: boolean }
): Promise<{ sent: number; failed: number }> {
  if (notificationIds.length === 0) return { sent: 0, failed: 0 };
  await connectToDatabase();

  const notifications = await Notification.find({ _id: { $in: notificationIds } })
    .populate("providerId", "email name providerCode")
    .exec();

  let sent = 0;
  let failed = 0;

  for (const notif of notifications) {
    const provider = notif.providerId as unknown as {
      _id: Types.ObjectId;
      email?: string;
      name?: string;
      providerCode?: string;
    };

    const result = options?.forceFail
      ? { delivered: false, error: "Simulated forced notification delivery failure for testing." }
      : await attemptNotificationChannelDelivery({
          _id: notif._id as Types.ObjectId,
          title: notif.title,
          message: notif.message,
          providerEmail: provider?.email,
        });

    if (result.delivered) {
      notif.deliveryStatus = "sent";
      notif.sentAt = new Date();
      notif.lastError = null;
      await notif.save();
      sent += 1;

      await Lead.updateOne(
        { _id: notif.leadId },
        {
          $push: {
            timeline: {
              step: "Notification Sent",
              status: "success",
              message: `Notification ${notif.notificationCode} delivered to ${provider?.providerCode || "provider"}.`,
              timestamp: new Date(),
            },
          },
        }
      );

      emitAdminRealtimeEvent(SOCKET_EVENTS.NOTIFICATION_SENT, {
        notificationId: String(notif._id),
        notificationCode: notif.notificationCode,
        leadId: String(notif.leadId),
        providerId: String(provider?._id ?? notif.providerId),
      });
    } else {
      notif.deliveryStatus = "failed";
      notif.lastError = result.error || "Unknown notification delivery error";
      await notif.save();
      failed += 1;

      await Lead.updateOne(
        { _id: notif.leadId },
        {
          $push: {
            timeline: {
              step: "Notification Failed",
              status: "warning",
              message: `Notification ${notif.notificationCode} failed (${notif.lastError}). Assignment kept intact.`,
              timestamp: new Date(),
            },
          },
        }
      );

      emitAdminRealtimeEvent(SOCKET_EVENTS.NOTIFICATION_FAILED, {
        notificationId: String(notif._id),
        notificationCode: notif.notificationCode,
        leadId: String(notif.leadId),
        error: notif.lastError,
      });
    }
  }

  return { sent, failed };
}

/**
 * Retries a failed (or pending) notification without creating duplicate assignments.
 */
export async function retryNotificationById(
  notificationId: string,
  actor: { id: string; email: string }
): Promise<INotification> {
  await connectToDatabase();
  const notif = await Notification.findById(notificationId);
  if (!notif) {
    throw new AppError("Notification not found", 404, "NOT_FOUND");
  }

  if (notif.deliveryStatus === "sent") {
    throw new AppError("Notification has already been delivered.", 409, "ALREADY_SENT");
  }

  const provider = await Provider.findById(notif.providerId).lean();
  const delivery = await attemptNotificationChannelDelivery({
    _id: notif._id as Types.ObjectId,
    title: notif.title,
    message: notif.message,
    providerEmail: provider?.email,
  });

  notif.retryCount += 1;
  if (delivery.delivered) {
    notif.deliveryStatus = "sent";
    notif.sentAt = new Date();
    notif.lastError = null;
  } else {
    notif.deliveryStatus = "failed";
    notif.lastError = delivery.error || "Retry delivery failed";
  }
  await notif.save();

  await recordAuditLog({
    actorType: "admin",
    actorId: actor.id,
    actorEmail: actor.email,
    action: "notification.retry",
    entityType: "Notification",
    entityId: String(notif._id),
    details: {
      notificationCode: notif.notificationCode,
      retryCount: notif.retryCount,
      deliveryStatus: notif.deliveryStatus,
      lastError: notif.lastError,
    },
  });

  if (notif.deliveryStatus === "sent") {
    emitAdminRealtimeEvent(SOCKET_EVENTS.NOTIFICATION_SENT, {
      notificationId: String(notif._id),
      notificationCode: notif.notificationCode,
      leadId: String(notif.leadId),
      retried: true,
    });
  } else {
    emitAdminRealtimeEvent(SOCKET_EVENTS.NOTIFICATION_FAILED, {
      notificationId: String(notif._id),
      notificationCode: notif.notificationCode,
      leadId: String(notif.leadId),
      error: notif.lastError,
    });
  }

  return notif;
}
