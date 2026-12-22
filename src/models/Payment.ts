import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import { DEFAULT_SUBSCRIPTION_CURRENCY } from "@/constants";

export interface IPayment extends Document {
  providerId: Types.ObjectId;
  subscriptionId: Types.ObjectId;
  paymentReference: string;
  amount: number;
  currency: string;
  status: "pending" | "succeeded" | "failed";
  gateway: string;
  failureReason?: string | null;
  paidAt?: Date | null;
  metadata?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentSchema = new Schema<IPayment>(
  {
    providerId: { type: Schema.Types.ObjectId, ref: "Provider", required: true },
    subscriptionId: { type: Schema.Types.ObjectId, ref: "Subscription", required: true },
    paymentReference: { type: String, required: true, unique: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, required: true, default: DEFAULT_SUBSCRIPTION_CURRENCY, uppercase: true },
    status: {
      type: String,
      enum: ["pending", "succeeded", "failed"],
      default: "pending",
    },
    gateway: { type: String, default: "prowider_sim_gateway" },
    failureReason: { type: String, default: null },
    paidAt: { type: Date, default: null },
    metadata: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

PaymentSchema.index({ providerId: 1, createdAt: -1 });
PaymentSchema.index({ status: 1, createdAt: -1 });

export const Payment: Model<IPayment> =
  mongoose.models.Payment || mongoose.model<IPayment>("Payment", PaymentSchema);
