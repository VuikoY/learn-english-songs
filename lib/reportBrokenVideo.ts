export function isReportableYouTubeError(code: number): boolean {
  return code === 100 || code === 101 || code === 150;
}

export function reportBrokenVideo(videoId: string, errorCode: number): void {
  if (!isReportableYouTubeError(errorCode)) return;

  void fetch("/api/videos/report-broken", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ videoId, errorCode }),
  }).then((response) => {
    if (!response.ok) {
      console.error("[youtube-player] Could not report an unavailable video.", { status: response.status });
    }
  }).catch((reason: unknown) => {
    console.error("[youtube-player] Could not report an unavailable video.", {
      code: reason instanceof Error ? reason.message : "UNKNOWN_ERROR",
    });
  });
}
