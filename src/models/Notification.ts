import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface INotification extends Document {
  notificationCode: string;
  leadId: Types.ObjectId;
  providerId: Types.ObjectId;
  assignmentId?: Types.ObjectId | null;
  type: "in_app" | "email";
  channel: "in_app" | "email";
  title: string;
  message: string;
  deliveryStatus: "pending" | "sent" | "failed";
  retryCount: number;
  lastError?: string | null;
  sentAt?: Date | null;
  isRead: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    notificationCode: { type: String, required: true, unique: true, trim: true },
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
    providerId: { type: Schema.Types.ObjectId, ref: "Provider", required: true },
    assignmentId: { type: Schema.Types.ObjectId, ref: "LeadAssignment", default: null },
    type: { type: String, enum: ["in_app", "email"], default: "in_app" },
    channel: { type: String, enum: ["in_app", "email"], default: "in_app" },
    title: { type: String, required: true },
    message: { type: String, required: true },
    deliveryStatus: {
      type: String,
      enum: ["pending", "sent", "failed"],
      default: "pending",
    },
    retryCount: { type: Number, default: 0, min: 0 },
    lastError: { type: String, default: null },
    sentAt: { type: Date, default: null },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

NotificationSchema.index({ deliveryStatus: 1, createdAt: -1 });
NotificationSchema.index({ leadId: 1, providerId: 1 });

export const Notification: Model<INotification> =
  mongoose.models.Notification ||
  mongoose.model<INotification>("Notification", NotificationSchema);
