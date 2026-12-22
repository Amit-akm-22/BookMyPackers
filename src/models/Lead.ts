import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";
import type { AllocationStatus, LeadStatus, TimelineEntry } from "@/types";

export interface ILead extends Document {
  leadCode: string;
  customerName: string;
  mobileNumber: string;
  normalizedMobile: string;
  city: string;
  serviceId: Types.ObjectId;
  description: string;
  leadStatus: LeadStatus;
  allocationStatus: AllocationStatus;
  assignedProviders: Types.ObjectId[];
  pendingReason?: string | null;
  source: "public_form" | "admin_manual" | "test_tool";
  allocationAttempts: number;
  lastAllocationAttemptAt?: Date | null;
  allocatedAt?: Date | null;
  timeline: TimelineEntry[];
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TimelineEntrySchema = new Schema<TimelineEntry>(
  {
    step: { type: String, required: true },
    status: { type: String, enum: ["info", "success", "warning", "error"], required: true },
    message: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    metadata: { type: Schema.Types.Mixed },
  },
  { _id: false }
);

const LeadSchema = new Schema<ILead>(
  {
    leadCode: { type: String, required: true, unique: true, trim: true },
    customerName: { type: String, required: true, trim: true, maxlength: 120 },
    mobileNumber: { type: String, required: true, trim: true },
    normalizedMobile: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true, maxlength: 100 },
    serviceId: { type: Schema.Types.ObjectId, ref: "Service", required: true },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    leadStatus: {
      type: String,
      enum: ["New", "Processing", "Allocated", "Pending Allocation", "Failed", "Archived"],
      default: "New",
    },
    allocationStatus: {
      type: String,
      enum: ["Pending", "Allocated", "Pending Allocation", "Failed"],
      default: "Pending",
    },
    assignedProviders: [{ type: Schema.Types.ObjectId, ref: "Provider" }],
    pendingReason: { type: String, default: null },
    source: {
      type: String,
      enum: ["public_form", "admin_manual", "test_tool"],
      default: "public_form",
    },
    allocationAttempts: { type: Number, default: 0 },
    lastAllocationAttemptAt: { type: Date, default: null },
    allocatedAt: { type: Date, default: null },
    timeline: { type: [TimelineEntrySchema], default: [] },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Enforces duplicate enquiry prevention at the database level:
// Same mobile cannot submit another enquiry for the same service,
// while allowing the same mobile to submit for different services.
LeadSchema.index({ normalizedMobile: 1, serviceId: 1 }, { unique: true });

LeadSchema.index({ createdAt: -1 });
LeadSchema.index({ allocationStatus: 1, createdAt: -1 });
LeadSchema.index({ serviceId: 1, createdAt: -1 });
LeadSchema.index({ city: 1 });

export const Lead: Model<ILead> =
  mongoose.models.Lead || mongoose.model<ILead>("Lead", LeadSchema);
