import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { ProviderSubscriptionStatus } from "@/types";
import { DEFAULT_MONTHLY_QUOTA } from "@/constants";

export interface IProvider extends Document {
  providerCode: string;
  name: string;
  email: string;
  mobile: string;
  normalizedMobile: string;
  businessName: string;
  city: string;
  servicesOffered: Types.ObjectId[];
  monthlyLeadQuota: number;
  leadsReceivedThisMonth: number;
  billingPeriodKey: string;
  isActive: boolean;
  isDeleted: boolean;
  subscriptionStatus: ProviderSubscriptionStatus;
  activeSubscriptionId?: Types.ObjectId | null;
  subscriptionExpiresAt?: Date | null;
  lastLeadAssignedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const ProviderSchema = new Schema<IProvider>(
  {
    providerCode: { type: String, required: true, unique: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    mobile: { type: String, required: true, trim: true },
    normalizedMobile: { type: String, required: true, trim: true, index: true },
    businessName: { type: String, required: true, trim: true, maxlength: 150 },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    servicesOffered: [{ type: Schema.Types.ObjectId, ref: "Service", required: true }],
    monthlyLeadQuota: { type: Number, required: true, default: DEFAULT_MONTHLY_QUOTA, min: 1 },
    leadsReceivedThisMonth: { type: Number, required: true, default: 0, min: 0 },
    billingPeriodKey: { type: String, required: true },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    subscriptionStatus: {
      type: String,
      enum: ["pending", "active", "expired"],
      default: "pending",
    },
    activeSubscriptionId: { type: Schema.Types.ObjectId, ref: "Subscription", default: null },
    subscriptionExpiresAt: { type: Date, default: null },
    lastLeadAssignedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

ProviderSchema.virtual("remainingQuota").get(function (this: IProvider) {
  return Math.max(0, (this.monthlyLeadQuota ?? 0) - (this.leadsReceivedThisMonth ?? 0));
});

ProviderSchema.index({ isActive: 1, isDeleted: 1, subscriptionStatus: 1 });
ProviderSchema.index({ servicesOffered: 1, isActive: 1, isDeleted: 1 });

export const Provider: Model<IProvider> =
  mongoose.models.Provider || mongoose.model<IProvider>("Provider", ProviderSchema);
