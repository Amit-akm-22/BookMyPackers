import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IRotationHistoryEntry {
  leadId: Types.ObjectId;
  leadCode: string;
  mandatoryProviderIds: Types.ObjectId[];
  rotatingProviderIds: Types.ObjectId[];
  selectedProviderCodes: string[];
  selectedAt: Date;
}

export interface IRotationState extends Document {
  serviceId: Types.ObjectId;
  lastCursorIndex: number;
  lastSelectedProviderIds: Types.ObjectId[];
  providerSelectionCounts: Map<string, number>;
  totalAllocationsCount: number;
  history: IRotationHistoryEntry[];
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

const RotationHistoryEntrySchema = new Schema<IRotationHistoryEntry>(
  {
    leadId: { type: Schema.Types.ObjectId, ref: "Lead", required: true },
    leadCode: { type: String, required: true },
    mandatoryProviderIds: [{ type: Schema.Types.ObjectId, ref: "Provider" }],
    rotatingProviderIds: [{ type: Schema.Types.ObjectId, ref: "Provider" }],
    selectedProviderCodes: [{ type: String }],
    selectedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const RotationStateSchema = new Schema<IRotationState>(
  {
    serviceId: { type: Schema.Types.ObjectId, ref: "Service", required: true, unique: true },
    lastCursorIndex: { type: Number, default: -1 },
    lastSelectedProviderIds: [{ type: Schema.Types.ObjectId, ref: "Provider" }],
    providerSelectionCounts: { type: Map, of: Number, default: {} },
    totalAllocationsCount: { type: Number, default: 0 },
    history: { type: [RotationHistoryEntrySchema], default: [] },
    version: { type: Number, default: 0 },
  },
  { timestamps: true }
);

export const RotationState: Model<IRotationState> =
  mongoose.models.RotationState ||
  mongoose.model<IRotationState>("RotationState", RotationStateSchema);
