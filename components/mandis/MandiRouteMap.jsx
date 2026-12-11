"use client";

import { useEffect, useRef } from "react";
import "leaflet/dist/leaflet.css";

/**
 * Interactive OpenStreetMap + Leaflet map displaying the farmer's origin,
 * nearby APMC mandis, and the driving route polyline to the selected mandi.
 */
export function MandiRouteMap({
  origin,
  mandis = [],
  selectedMandi,
  routeCoordinates = [],
  onSelectMandi,
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const leafletRef = useRef(null);

  useEffect(() => {
    let active = true;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const L = (await import("leaflet")).default;
      if (!active || !containerRef.current) return;

      leafletRef.current = L;
      const map = L.map(containerRef.current, {
        center: [30.901, 75.8573],
        zoom: 9,
        scrollWheelZoom: true,
      });

      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "&copy; OpenStreetMap contributors",
        maxZoom: 18,
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;
    }

    initMap();

    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    const L = leafletRef.current;
    if (!map || !group || !L) return;

    group.clearLayers();
    const boundsPoints = [];

    // Draw driving route polyline
    if (Array.isArray(routeCoordinates) && routeCoordinates.length >= 2) {
      L.polyline(routeCoordinates, {
        color: "#0F2E1D",
        weight: 6,
        opacity: 0.9,
      }).addTo(group);

      L.polyline(routeCoordinates, {
        color: "#F2B33D",
        weight: 2.5,
        dashArray: "8 8",
        opacity: 0.95,
      }).addTo(group);

      for (const pt of routeCoordinates) {
        boundsPoints.push(pt);
      }
    }

    // Draw origin marker
    if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
      const originIcon = L.divIcon({
        className: "",
        iconSize: [28, 28],
        iconAnchor: [14, 14],
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#2563EB;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;color:#FFF;font-size:12px;font-weight:700;">●</div>`,
      });
      L.marker([origin.lat, origin.lng], { icon: originIcon })
        .bindPopup(`<strong>Origin</strong><br/>${origin.label || "Your Location"}`)
        .addTo(group);
      boundsPoints.push([origin.lat, origin.lng]);
    }

    // Draw mandi markers
    for (const mandi of mandis) {
      if (!Number.isFinite(mandi.lat) || !Number.isFinite(mandi.lng)) continue;
      const isSelected =
        selectedMandi &&
        selectedMandi.market === mandi.market &&
        selectedMandi.district === mandi.district;

      const pinBg = isSelected ? "#F2B33D" : "#0F2E1D";
      const pinText = isSelected ? "#0F2E1D" : "#FFFFFF";
      const size = isSelected ? 34 : 26;

      const icon = L.divIcon({
        className: "",
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${pinBg};color:${pinText};border:2px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;cursor:pointer;">🌾</div>`,
      });

      const marker = L.marker([mandi.lat, mandi.lng], {
        icon,
        zIndexOffset: isSelected ? 500 : 100,
      }).addTo(group);

      marker.bindPopup(
        `<strong>${mandi.market}</strong><br/>${mandi.district}, ${mandi.state}<br/>₹${Number(
          mandi.modalPrice || 0
        ).toLocaleString("en-IN")}/qtl • ${mandi.distanceKm} km`
      );
      marker.on("click", () => {
        if (onSelectMandi) onSelectMandi(mandi);
      });

      if (isSelected) {
        boundsPoints.push([mandi.lat, mandi.lng]);
      }
    }

    if (boundsPoints.length >= 2) {
      map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 13 });
    } else if (origin && Number.isFinite(origin.lat) && Number.isFinite(origin.lng)) {
      map.setView([origin.lat, origin.lng], 10);
    }
  }, [origin, mandis, selectedMandi, routeCoordinates, onSelectMandi]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[360px] md:h-[440px] rounded-2xl overflow-hidden border border-light-outline-variant/60 bg-light-surface-container z-0"
      aria-label="Interactive mandi route map"
    />
  );
}
