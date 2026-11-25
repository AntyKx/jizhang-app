"use client";

import { useEffect, useState } from "react";

// Dev-only diagnostics for the "bottom nav floats up" iOS report. Turn on
// by opening any page with ?debug=vv (kept for the session; ?debug=off
// clears it). Shows the viewport numbers that decide where position:fixed
// bars land, so a screenshot of the broken state says what moved.
export function ViewportDebug() {
  const [info, setInfo] = useState("");

  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("debug");
    if (p === "vv") sessionStorage.setItem("vvdebug", "1");
    if (p === "off") sessionStorage.removeItem("vvdebug");
    if (sessionStorage.getItem("vvdebug") !== "1") return;
    const read = () => {
      const vv = window.visualViewport;
      const nav = document.querySelector("nav.fixed");
      const navRect = nav?.getBoundingClientRect();
      const b = document.body.style;
      setInfo(
        [
          `inner ${window.innerWidth}x${window.innerHeight}`,
          `client ${document.documentElement.clientHeight}`,
          `vv ${vv ? `${Math.round(vv.height)} top${Math.round(vv.offsetTop)} pg${Math.round(vv.pageTop)} s${vv.scale.toFixed(2)}` : "-"}`,
          `scrollY ${Math.round(window.scrollY)} doc ${document.documentElement.scrollHeight}`,
          `nav top${navRect ? Math.round(navRect.top) : "-"} bot${navRect ? Math.round(navRect.bottom) : "-"}`,
          `body ${b.position || "-"} ${b.top || ""} ov:${getComputedStyle(document.documentElement).overflow}/${getComputedStyle(document.body).overflow}`,
          `focus ${document.activeElement?.tagName ?? "-"}`,
        ].join("\n"),
      );
    };
    const first = window.setTimeout(read, 0);
    const id = window.setInterval(read, 500);
    window.visualViewport?.addEventListener("resize", read);
    window.visualViewport?.addEventListener("scroll", read);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      window.visualViewport?.removeEventListener("resize", read);
      window.visualViewport?.removeEventListener("scroll", read);
    };
  }, []);

  if (!info) return null;
  return (
    <pre className="pointer-events-none fixed top-[calc(env(safe-area-inset-top)+60px)] left-2 z-[100] rounded-md bg-black/75 p-2 font-mono text-[10px] leading-tight text-white">
      {info}
    </pre>
  );
}
