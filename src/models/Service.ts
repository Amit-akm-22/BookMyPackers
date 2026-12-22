import mongoose, { Schema, type Document, type Model } from "mongoose";
import type { ServiceStatus } from "@/types";

export interface IService extends Document {
  name: string;
  slug: string;
  description: string;
  icon: string;
  status: ServiceStatus;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ServiceSchema = new Schema<IService>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    description: { type: String, required: true, trim: true, maxlength: 1000 },
    icon: { type: String, default: "Briefcase", trim: true },
    status: {
      type: String,
      enum: ["active", "inactive", "archived"],
      default: "active",
    },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

ServiceSchema.index({ status: 1, isDeleted: 1 });
ServiceSchema.index({ name: 1 });

export const Service: Model<IService> =
  mongoose.models.Service || mongoose.model<IService>("Service", ServiceSchema);
