import { ImageResponse } from "next/og";
import { fetchPublicMission } from "@/lib/missions-api";

export const runtime = "edge";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id");
  const mission = id ? await fetchPublicMission(id).catch(() => null) : null;
  const title = mission?.title || "Quid mission";
  const reward = mission ? `${mission.rewardAmount} ${mission.rewardToken}` : "";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "64px",
          backgroundColor: "#0a0a0a",
          color: "#fafafa",
          fontSize: 32,
        }}
      >
        <div style={{ fontSize: 24, textTransform: "uppercase", letterSpacing: 4, opacity: 0.7 }}>
          Quid mission
        </div>
        <div style={{ fontSize: 56, fontWeight: 900, marginTop: 24, maxWidth: 900 }}>
          {title}
        </div>
        {reward ? (
          <div style={{ fontSize: 28, marginTop: 32, opacity: 0.9 }}>Reward: {reward}</div>
        ) : null}
      </div>
    ),
    { width: 1200, height: 630 },
  );
}
