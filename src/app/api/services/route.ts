import { connectToDatabase } from "@/lib/mongodb";
import { serviceRepository } from "@/repositories/service.repository";
import { handleApiError, okResponse } from "@/middleware/error.middleware";

export async function GET() {
  try {
    await connectToDatabase();
    const services = await serviceRepository.findActiveServices();
    return okResponse({ services });
  } catch (error) {
    return handleApiError(error);
  }
}
