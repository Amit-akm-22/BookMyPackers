import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface ILeadAssignment extends Document {
  leadId: Types.ObjectId;
  providerId: Types.ObjectId;
  serviceId: Types.ObjectId;
  assignmentType: "mandatory" | "rotating" | "manual";
  assignmentMode: "automatic" | "manual";
  status: "active" | "superseded" | "cancelled";
  billingPeriodKey: string;
  assignedBy: string;
  supersededAt?: Date | null;
  supersededBy?: string | null;
  notes?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const LeadAssignmentSchema = new Schema<ILeadAssignment>(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
    providerId: { type: Schema.Types.ObjectId, ref: "Provider", required: true },
    serviceId: { type: Schema.Types.ObjectId, ref: "Service", required: true },
    assignmentType: {
      type: String,
      enum: ["mandatory", "rotating", "manual"],
      required: true,
    },
    assignmentMode: {
      type: String,
      enum: ["automatic", "manual"],
      required: true,
    },
    status: {
      type: String,
      enum: ["active", "superseded", "cancelled"],
      default: "active",
    },
    billingPeriodKey: { type: String, required: true },
    assignedBy: { type: String, default: "system" },
    supersededAt: { type: Date, default: null },
    supersededBy: { type: String, default: null },
    notes: { type: String, default: null },
  },
  { timestamps: true }
);

// Guarantees no duplicate lead-provider assignment at DB level
LeadAssignmentSchema.index({ leadId: 1, providerId: 1 }, { unique: true });
LeadAssignmentSchema.index({ providerId: 1, status: 1, createdAt: -1 });
LeadAssignmentSchema.index({ leadId: 1, status: 1 });

export const LeadAssignment: Model<ILeadAssignment> =
  mongoose.models.LeadAssignment ||
  mongoose.model<ILeadAssignment>("LeadAssignment", LeadAssignmentSchema);
