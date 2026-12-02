/// <reference types="@types/google.maps" />
import React, { useEffect, useRef } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import type { RouteCoordinate, RouteWaypoint } from '../types/navigation';

interface RealGoogleStreetMapViewProps {
  apiKey: string;
  languageCode: string;
  center: { lat: number; lng: number };
  zoom: number;
  mapTypeId: 'roadmap' | 'satellite' | 'hybrid';
  plotMode: boolean;
  gpsLatitude: number | null;
  gpsLongitude: number | null;
  compassHeading: number | null;
  polylineCoords: RouteCoordinate[];
  markerPoints: RouteCoordinate[];
  routeSteps: RouteWaypoint[];
  selectedStepIndex: number;
  isShowingSavedRoute: boolean;
  onMapClick: (lat: number, lng: number) => void;
  onSelectStepIndex: (index: number) => void;
  onCameraSync: (center: { lat: number; lng: number }, zoom: number) => void;
}

interface GoogleRouteOverlayProps {
  polylineCoords: RouteCoordinate[];
  isShowingSavedRoute: boolean;
  center: { lat: number; lng: number };
  zoom: number;
  selectedStep: RouteWaypoint | null;
}

function GoogleRouteOverlay({
  polylineCoords,
  isShowingSavedRoute,
  center,
  zoom,
  selectedStep,
}: GoogleRouteOverlayProps) {
  const map = useMap();
  const outlineRef = useRef<google.maps.Polyline | null>(null);
  const pathRef = useRef<google.maps.Polyline | null>(null);
  const lastFitSigRef = useRef<string>('');

  // Render exact walking route polyline with high-contrast outline
  useEffect(() => {
    if (!map || typeof google === 'undefined' || !google.maps?.Polyline) return;

    outlineRef.current?.setMap(null);
    pathRef.current?.setMap(null);
    outlineRef.current = null;
    pathRef.current = null;

    if (polylineCoords.length < 2) return;

    const path = polylineCoords.map((pt) => ({ lat: pt.lat, lng: pt.lng }));

    const outline = new google.maps.Polyline({
      path,
      geodesic: true,
      strokeColor: '#0C0A09',
      strokeOpacity: 0.78,
      strokeWeight: 8,
      zIndex: 10,
    });
    outline.setMap(map);
    outlineRef.current = outline;

    const inner = new google.maps.Polyline({
      path,
      geodesic: true,
      strokeColor: isShowingSavedRoute ? '#38BDF8' : '#FBBF24',
      strokeOpacity: 1,
      strokeWeight: 4.5,
      zIndex: 11,
    });
    inner.setMap(map);
    pathRef.current = inner;

    const sig = `${path.length}:${path[0].lat.toFixed(4)},${path[0].lng.toFixed(4)}->${path[path.length - 1].lat.toFixed(4)},${path[path.length - 1].lng.toFixed(4)}`;
    if (sig !== lastFitSigRef.current && google.maps.LatLngBounds) {
      lastFitSigRef.current = sig;
      const bounds = new google.maps.LatLngBounds();
      for (const pt of path) {
        bounds.extend(pt);
      }
      map.fitBounds(bounds, 44);
    }

    return () => {
      outlineRef.current?.setMap(null);
      pathRef.current?.setMap(null);
      outlineRef.current = null;
      pathRef.current = null;
    };
  }, [isShowingSavedRoute, map, polylineCoords]);

  // Smoothly pan to the currently highlighted route step when user steps through Street View cards
  useEffect(() => {
    if (
      !map ||
      !selectedStep ||
      typeof selectedStep.lat !== 'number' ||
      typeof selectedStep.lng !== 'number'
    ) {
      return;
    }
    map.panTo({ lat: selectedStep.lat, lng: selectedStep.lng });
  }, [map, selectedStep?.id]);

  // Sync external center / zoom changes (e.g. GPS recenter or +/- buttons)
  useEffect(() => {
    if (!map) return;
    const currentCenter = map.getCenter();
    if (currentCenter) {
      const dLat = Math.abs(currentCenter.lat() - center.lat);
      const dLng = Math.abs(currentCenter.lng() - center.lng);
      if (dLat > 0.0001 || dLng > 0.0001) {
        map.panTo(center);
      }
    }
    if (map.getZoom() !== zoom) {
      map.setZoom(zoom);
    }
  }, [center.lat, center.lng, map, zoom]);

  return null;
}

export function RealGoogleStreetMapView({
  apiKey,
  languageCode,
  center,
  zoom,
  mapTypeId,
  plotMode,
  gpsLatitude,
  gpsLongitude,
  compassHeading,
  polylineCoords,
  markerPoints,
  routeSteps,
  selectedStepIndex,
  isShowingSavedRoute,
  onMapClick,
  onSelectStepIndex,
  onCameraSync,
}: RealGoogleStreetMapViewProps) {
  const langPrefix = (languageCode || 'en').split('-')[0];
  const selectedStep = routeSteps[selectedStepIndex] ?? null;

  return (
    <APIProvider apiKey={apiKey} language={langPrefix}>
      <div className="h-full w-full">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={center}
          defaultZoom={zoom}
          mapTypeId={mapTypeId}
          gestureHandling="greedy"
          disableDefaultUI={true}
          clickableIcons={!plotMode}
          onClick={(ev) => {
            const latLng = ev.detail?.latLng;
            if (latLng && typeof latLng.lat === 'number' && typeof latLng.lng === 'number') {
              onMapClick(latLng.lat, latLng.lng);
            }
          }}
          onCameraChanged={(ev) => {
            const nextCenter = ev.detail?.center;
            const nextZoom = ev.detail?.zoom;
            if (
              nextCenter &&
              typeof nextCenter.lat === 'number' &&
              typeof nextCenter.lng === 'number' &&
              typeof nextZoom === 'number'
            ) {
              onCameraSync(nextCenter, Math.round(nextZoom));
            }
          }}
          className="h-full w-full"
        >
          <GoogleRouteOverlay
            polylineCoords={polylineCoords}
            isShowingSavedRoute={isShowingSavedRoute}
            center={center}
            zoom={zoom}
            selectedStep={selectedStep}
          />

          {/* Step Turn Markers along Exact Google Route (clickable to preview step Street View!) */}
          {routeSteps.length > 0
            ? routeSteps.map((st, idx) => {
                if (typeof st.lat !== 'number' || typeof st.lng !== 'number') return null;
                const isStart = idx === 0;
                const isSelected = idx === selectedStepIndex;
                return (
                  <AdvancedMarker
                    key={st.id}
                    position={{ lat: st.lat, lng: st.lng }}
                    zIndex={isSelected ? 35 : isStart ? 25 : 20}
                    onClick={() => onSelectStepIndex(idx)}
                  >
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-extrabold shadow-md transition-transform ${
                        isSelected
                          ? 'scale-125 bg-sky-500 text-white ring-4 ring-sky-400/40'
                          : isStart
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-400 text-stone-950'
                      }`}
                    >
                      {isStart ? 'S' : idx + 1}
                    </div>
                  </AdvancedMarker>
                );
              })
            : markerPoints.map((pt, idx) => {
                const isStart = idx === 0;
                const isEnd = idx === markerPoints.length - 1 && idx > 0;
                return (
                  <AdvancedMarker
                    key={`${pt.lat}-${pt.lng}-${idx}`}
                    position={{ lat: pt.lat, lng: pt.lng }}
                    zIndex={20 + idx}
                  >
                    <div
                      className={`flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-extrabold shadow-md ${
                        isStart
                          ? 'bg-emerald-600 text-white'
                          : isEnd
                            ? 'bg-red-600 text-white'
                            : 'bg-amber-400 text-stone-950'
                      }`}
                    >
                      {isStart ? 'S' : isEnd ? 'E' : idx + 1}
                    </div>
                  </AdvancedMarker>
                );
              })}

          {/* Destination Pin at the end of exact Google Route */}
          {routeSteps.length > 0 && (() => {
            const lastStep = routeSteps[routeSteps.length - 1];
            const endLat = lastStep.endLat ?? polylineCoords[polylineCoords.length - 1]?.lat;
            const endLng = lastStep.endLng ?? polylineCoords[polylineCoords.length - 1]?.lng;
            if (typeof endLat !== 'number' || typeof endLng !== 'number') return null;
            return (
              <AdvancedMarker position={{ lat: endLat, lng: endLng }} zIndex={30}>
                <div className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-red-600 text-[11px] font-extrabold text-white shadow-md">
                  E
                </div>
              </AdvancedMarker>
            );
          })()}

          {/* Live User GPS Blue Dot + Compass Cone */}
          {gpsLatitude !== null && gpsLongitude !== null && (
            <AdvancedMarker position={{ lat: gpsLatitude, lng: gpsLongitude }} zIndex={40}>
              <div className="relative flex items-center justify-center">
                <span className="absolute h-10 w-10 rounded-full bg-sky-500/30 animate-ping" />
                {compassHeading !== null && (
                  <div
                    style={{ transform: `rotate(${compassHeading}deg)` }}
                    className="absolute -top-5 flex flex-col items-center"
                  >
                    <div className="h-0 w-0 border-x-[6px] border-b-[12px] border-x-transparent border-b-sky-500/85" />
                  </div>
                )}
                <span className="relative h-4 w-4 rounded-full border-2 border-white bg-sky-500 shadow-lg" />
              </div>
            </AdvancedMarker>
          )}
        </GoogleMap>
      </div>
    </APIProvider>
  );
}
