import { NextResponse, type NextRequest } from "next/server";
import { getClientIp } from "@/lib/rate-limit";
import { processPaymentWebhook } from "@/services/payment.service";
import { handleApiError } from "@/middleware/error.middleware";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signatureHeader =
      request.headers.get("x-prowider-signature") ||
      request.headers.get("x-webhook-signature");
    const ipAddress = getClientIp(request.headers);

    const result = await processPaymentWebhook({
      rawBody,
      signatureHeader,
      ipAddress,
    });

    return NextResponse.json(result.body, { status: result.statusCode });
  } catch (error) {
    return handleApiError(error);
  }
}
