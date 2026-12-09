"use client";

import { Component, useRef, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { useInView, useReducedMotion } from "framer-motion";
import { useTranslation } from "@/components/LanguageProvider";
import { HeroStageFallback } from "@/components/three/HeroStageFallback";

class Hero3DErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // Gracefully fall back to static hero visual if WebGL/CDN fails
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

const HeroGlobeScene = dynamic(() => import("./HeroGlobeScene"), {
  ssr: false,
  loading: () => <HeroStageFallback />,
});

const MOBILE_QUERY = "(max-width: 767px), (pointer: coarse)";

function subscribeViewport(callback) {
  if (typeof window === "undefined") return () => {};
  const mql = window.matchMedia(MOBILE_QUERY);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getCapableDesktopSnapshot() {
  if (typeof window === "undefined") return false;
  const isSmallOrTouch = window.matchMedia(MOBILE_QUERY).matches;
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 4;
  return !isSmallOrTouch && cores > 2 && memory > 2;
}

function getServerSnapshot() {
  return false;
}

export function HeroWheatStage() {
  const { t } = useTranslation();
  const containerRef = useRef(null);
  const prefersReducedMotion = useReducedMotion();
  const isInView = useInView(containerRef, { amount: 0.05 });
  const canRender3D = useSyncExternalStore(
    subscribeViewport,
    getCapableDesktopSnapshot,
    getServerSnapshot
  );

  const showInteractive3D = canRender3D && !prefersReducedMotion;

  return (
    <div
      ref={containerRef}
      id="hero-3d-stage"
      className="w-full h-80 md:h-96 rounded-2xl glass-panel border border-harvest-gold/35 flex flex-col items-center justify-center relative overflow-hidden"
    >
      <div className="gold-glow absolute inset-0 pointer-events-none" />

      {showInteractive3D ? (
        <Hero3DErrorBoundary fallback={<HeroStageFallback />}>
          <div className="w-full h-full relative z-10">
            <HeroGlobeScene isInView={isInView} />
            <div className="pointer-events-none absolute bottom-3 inset-x-3 flex justify-center">
              <span className="px-3 py-1 rounded-full bg-dark-surface-container-low/85 border border-harvest-gold/30 font-label text-label-sm text-harvest-gold text-center max-w-full leading-snug">
                {t("common.freshFromFieldCaption")}
              </span>
            </div>
          </div>
        </Hero3DErrorBoundary>
      ) : (
        <HeroStageFallback />
      )}
    </div>
  );
}
