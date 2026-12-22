import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { SubscriptionStatus } from "@/types";
import { DEFAULT_MONTHLY_QUOTA, DEFAULT_SUBSCRIPTION_CURRENCY, DEFAULT_SUBSCRIPTION_PRICE } from "@/constants";

export interface ISubscription extends Document {
  providerId: Types.ObjectId;
  planName: string;
  amount: number;
  currency: string;
  quotaLimit: number;
  billingPeriodKey: string;
  status: SubscriptionStatus;
  startsAt: Date;
  expiresAt: Date;
  activatedAt?: Date | null;
  lastPaymentId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionSchema = new Schema<ISubscription>(
  {
    providerId: { type: Schema.Types.ObjectId, ref: "Provider", required: true },
    planName: { type: String, required: true, default: "Monthly Pro - 10 Leads" },
    amount: { type: Number, required: true, default: DEFAULT_SUBSCRIPTION_PRICE, min: 0 },
    currency: { type: String, required: true, default: DEFAULT_SUBSCRIPTION_CURRENCY, uppercase: true },
    quotaLimit: { type: Number, required: true, default: DEFAULT_MONTHLY_QUOTA, min: 1 },
    billingPeriodKey: { type: String, required: true },
    status: {
      type: String,
      enum: ["pending", "active", "expired", "failed", "cancelled"],
      default: "pending",
    },
    startsAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
    activatedAt: { type: Date, default: null },
    lastPaymentId: { type: Schema.Types.ObjectId, ref: "Payment", default: null },
  },
  { timestamps: true }
);

SubscriptionSchema.index({ providerId: 1, status: 1, createdAt: -1 });

export const Subscription: Model<ISubscription> =
  mongoose.models.Subscription ||
  mongoose.model<ISubscription>("Subscription", SubscriptionSchema);
