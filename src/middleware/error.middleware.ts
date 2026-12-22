import { NextResponse } from "next/server";
import { ZodError } from "zod";
import type { ApiErrorResponse, ApiPaginationMeta, ApiSuccessResponse } from "@/types";
import { TransactionUnsupportedError } from "@/lib/mongodb";

export class AppError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST", details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function okResponse<T>(
  data: T,
  options?: { status?: number; meta?: ApiPaginationMeta; message?: string }
): NextResponse<ApiSuccessResponse<T>> {
  return NextResponse.json(
    {
      success: true,
      data,
      ...(options?.meta ? { meta: options.meta } : {}),
      ...(options?.message ? { message: options.message } : {}),
    },
    { status: options?.status ?? 200 }
  );
}

export function errorResponse(
  code: string,
  message: string,
  status = 400,
  details?: unknown
): NextResponse<ApiErrorResponse> {
  return NextResponse.json(
    {
      success: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status }
  );
}

export function handleApiError(error: unknown): NextResponse<ApiErrorResponse> {
  if (error instanceof AppError) {
    return errorResponse(error.code, error.message, error.statusCode, error.details);
  }

  if (error instanceof TransactionUnsupportedError) {
    return errorResponse(error.code, error.message, 503);
  }

  if (error instanceof ZodError) {
    return errorResponse("VALIDATION_ERROR", "Validation failed", 422, error.flatten());
  }

  // MongoDB duplicate key error
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  ) {
    const keyPattern = (error as { keyPattern?: Record<string, unknown> }).keyPattern ?? {};
    if ("normalizedMobile" in keyPattern && "serviceId" in keyPattern) {
      return errorResponse(
        "DUPLICATE_LEAD",
        "An enquiry with this mobile number already exists for the selected service.",
        409
      );
    }
    if ("eventId" in keyPattern) {
      return errorResponse(
        "DUPLICATE_WEBHOOK",
        "Duplicate webhook event detected and rejected.",
        409
      );
    }
    return errorResponse("DUPLICATE_RECORD", "A record with this unique value already exists.", 409);
  }

  console.error("[API Error]", error);

  const rawMsg = error instanceof Error ? error.message : "";
  if (
    rawMsg.includes("ECONNREFUSED") ||
    rawMsg.includes("Server selection timed out") ||
    rawMsg.includes("MongoServerSelectionError")
  ) {
    return errorResponse(
      "DATABASE_UNAVAILABLE",
      "Database connection failed. Ensure MongoDB replica set is running (run 'npm run db:local-rs' and 'npm run seed', or check MONGODB_URI in .env.local).",
      503
    );
  }

  const message =
    process.env.NODE_ENV === "production"
      ? "An unexpected internal server error occurred."
      : error instanceof Error
        ? error.message
        : "Unknown error";

  return errorResponse("INTERNAL_ERROR", message, 500);
}
