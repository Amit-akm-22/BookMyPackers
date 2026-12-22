import { NextResponse } from "next/server";
import { connectToDatabase, inspectMongoTopology } from "@/lib/mongodb";
import { getSocketServer } from "@/lib/socket";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await connectToDatabase();
    const topology = await inspectMongoTopology();
    const io = getSocketServer();

    return NextResponse.json({
      success: true,
      data: {
        status: "healthy",
        runtime: process.env.VERCEL ? "vercel" : "node",
        database: "connected",
        replicaSetTransactions: topology.isReplicaSet,
        socketServerOnline: Boolean(io),
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "UNHEALTHY",
          message: error instanceof Error ? error.message : "Health check failed",
        },
      },
      { status: 503 }
    );
  }
}
