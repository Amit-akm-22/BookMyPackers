import mongoose, { Schema, type Document, type Model, type Types } from "mongoose";

export interface IPaymentEvent extends Document {
  eventId: string;
  paymentReference: string;
  paymentId?: Types.ObjectId | null;
  providerId?: Types.ObjectId | null;
  eventType:
    | "payment.succeeded"
    | "payment.failed"
    | "webhook.invalid_signature"
    | "webhook.duplicate"
    | "webhook.unknown_reference"
    | "webhook.amount_mismatch";
  signatureValid: boolean;
  processingStatus:
    | "processed"
    | "rejected_duplicate"
    | "rejected_invalid_signature"
    | "rejected_validation"
    | "failed";
  payload: Record<string, unknown>;
  errorMessage?: string | null;
  processedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const PaymentEventSchema = new Schema<IPaymentEvent>(
  {
    eventId: { type: String, required: true, unique: true, trim: true },
    paymentReference: { type: String, required: true, trim: true, index: true },
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment", default: null },
    providerId: { type: Schema.Types.ObjectId, ref: "Provider", default: null },
    eventType: {
      type: String,
      enum: [
        "payment.succeeded",
        "payment.failed",
        "webhook.invalid_signature",
        "webhook.duplicate",
        "webhook.unknown_reference",
        "webhook.amount_mismatch",
      ],
      required: true,
    },
    signatureValid: { type: Boolean, required: true },
    processingStatus: {
      type: String,
      enum: [
        "processed",
        "rejected_duplicate",
        "rejected_invalid_signature",
        "rejected_validation",
        "failed",
      ],
      required: true,
    },
    payload: { type: Schema.Types.Mixed, required: true },
    errorMessage: { type: String, default: null },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

PaymentEventSchema.index({ createdAt: -1 });

export const PaymentEvent: Model<IPaymentEvent> =
  mongoose.models.PaymentEvent ||
  mongoose.model<IPaymentEvent>("PaymentEvent", PaymentEventSchema);
