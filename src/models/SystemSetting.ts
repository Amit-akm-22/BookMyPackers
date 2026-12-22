import mongoose, { Schema, type Document, type Model } from "mongoose";
import { DEFAULT_MONTHLY_QUOTA } from "@/constants";

export interface ISystemSetting extends Document {
  key: string;
  platformName: string;
  supportEmail: string;
  defaultMonthlyQuota: number;
  requireActiveSubscription: boolean;
  simulateEmailNotifications: boolean;
  simulateNotificationFailure: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const SystemSettingSchema = new Schema<ISystemSetting>(
  {
    key: { type: String, required: true, unique: true, default: "global" },
    platformName: { type: String, default: "Prowider Enterprise" },
    supportEmail: { type: String, default: "support@prowider.io" },
    defaultMonthlyQuota: { type: Number, default: DEFAULT_MONTHLY_QUOTA, min: 1 },
    requireActiveSubscription: { type: Boolean, default: true },
    simulateEmailNotifications: { type: Boolean, default: false },
    simulateNotificationFailure: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const SystemSetting: Model<ISystemSetting> =
  mongoose.models.SystemSetting ||
  mongoose.model<ISystemSetting>("SystemSetting", SystemSettingSchema);
