import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { StrategyKey } from "@/types";
import { REQUIRED_PROVIDERS_PER_LEAD } from "@/constants";

export interface IAllocationRule extends Document {
  serviceId: Types.ObjectId;
  strategyKey: StrategyKey;
  requiredProvidersCount: number;
  mandatoryProviderIds: Types.ObjectId[];
  rotatingProviderIds: Types.ObjectId[];
  allowDynamicRotatingPool: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AllocationRuleSchema = new Schema<IAllocationRule>(
  {
    serviceId: { type: Schema.Types.ObjectId, ref: "Service", required: true, unique: true },
    strategyKey: {
      type: String,
      enum: ["service_1", "service_2", "service_3", "custom"],
      default: "custom",
    },
    requiredProvidersCount: {
      type: Number,
      default: REQUIRED_PROVIDERS_PER_LEAD,
      min: 3,
      max: 3,
    },
    mandatoryProviderIds: [{ type: Schema.Types.ObjectId, ref: "Provider" }],
    rotatingProviderIds: [{ type: Schema.Types.ObjectId, ref: "Provider" }],
    allowDynamicRotatingPool: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export const AllocationRule: Model<IAllocationRule> =
  mongoose.models.AllocationRule ||
  mongoose.model<IAllocationRule>("AllocationRule", AllocationRuleSchema);
