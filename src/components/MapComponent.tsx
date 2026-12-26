import { fetchList } from '../lib/apiClient';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import MarkerClusterGroup from 'react-leaflet-cluster';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { Event } from '../types';
import { useState, useEffect } from 'react';
import { Circle, Polygon } from 'react-leaflet';
import { PriceWidget } from './PriceWidget';

import '../lib/leafletIcons';
import { placeTypeLabel } from '../lib/placeTypes';

// Drawn here, so the map needs no image from another site.
const placeIcon = L.divIcon({
  className: '',
  html: '<svg width="28" height="40" viewBox="0 0 28 40"><path d="M14 0C6 0 0 6 0 14c0 10 14 26 14 26s14-16 14-26C28 6 22 0 14 0z" fill="#d97706" stroke="#fff" stroke-width="1.5"/><circle cx="14" cy="14" r="5.5" fill="#fff"/></svg>',
  iconSize: [28, 40],
  iconAnchor: [14, 40],
  popupAnchor: [0, -36],
});

/** The map only reads its centre once, and the location can arrive later. */
function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng]);
  }, [map, lat, lng]);
  return null;
}

interface MapProps {
  events: Event[];
  userLocation?: { lat: number; lng: number } | null;
}

export default function MapComponent({ events, userLocation, onEventSelect, onPlaceSelect, onVibeSelect }: MapProps & { onEventSelect?: (e: Event) => void, onPlaceSelect?: (p: any) => void, onVibeSelect?: (v: any) => void }) {
  const [places, setPlaces] = useState<any[]>([]);
  const [vibes, setVibes] = useState<any[]>([]);

  useEffect(() => {
    fetchList('/api/places').then(setPlaces).catch(console.error);
    fetchList('/api/vibes').then(setVibes).catch(console.error);
  }, []);

  // Default center (e.g., Tehran)
  const defaultCenter: [number, number] = userLocation ? [userLocation.lat, userLocation.lng] : [35.6892, 51.3890];

  return (
    <div className="w-full h-full rounded-2xl overflow-hidden shadow-sm border border-gray-200 dark:border-white/10 relative z-0">
      <MapContainer 
        center={defaultCenter} 
        zoom={12} 
        className="w-full h-full"
        zoomControl={false}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
        />
        {userLocation && <Recenter lat={userLocation.lat} lng={userLocation.lng} />}
        <MarkerClusterGroup chunkedLoading>
        {(events || []).map((event) => {
          if (event.location && event.location.lat && event.location.lng) {
            return (
              <Marker key={event.id} position={[event.location.lat, event.location.lng]}>
                <Popup>
                  <div className="text-right" dir="rtl">
                    <h3 className="font-bold text-gray-900 text-sm mb-1">{event.title}</h3>
                    <p className="text-xs text-gray-500 leading-relaxed">{event.location.address}</p>
                    <div className="text-xs font-semibold text-teal-600 mt-2">
                      <PriceWidget cost={event.cost} currency={event.currency} />
                    </div>
                    {onEventSelect && <button className="mt-2 text-xs bg-teal-600 text-white px-2 py-1 rounded w-full" onClick={() => onEventSelect(event)}>جزئیات</button>}
                  </div>
                </Popup>
              </Marker>
            );
          }
          return null;
        })}
        </MarkerClusterGroup>
        
        {places.map(place => {
          if (place.lat && place.lng) {
            return (
              <Marker key={`place-${place.id}`} position={[place.lat, place.lng]} icon={placeIcon}>
                <Popup>
                  <div className="text-right" dir="rtl">
                    <h3 className="font-bold text-gray-800 text-sm mb-1">پاتوق: {place.name}</h3>
                    <p className="text-xs text-gray-600">{placeTypeLabel(place.type)}</p>
                    <p className="text-xs text-gray-500 leading-relaxed">{place.address}</p>
                    {onPlaceSelect && <button className="mt-2 text-xs bg-teal-600 text-white px-2 py-1 rounded w-full" onClick={() => onPlaceSelect(place)}>جزئیات</button>}
                  </div>
                </Popup>
              </Marker>
            )
          }
          return null;
        })}
        
        {vibes.map(vibe => {
          if (vibe.polygon && vibe.polygon.length > 2) {
            return (
              <Polygon key={`vibe-${vibe.id}`} positions={vibe.polygon.map((p: any) => [p.lat, p.lng])} color="#6366f1" fillColor="#6366f1" fillOpacity={0.4}>
                <Popup>
                  <div className="text-right" dir="rtl">
                    <h3 className="font-bold text-indigo-600 text-sm mb-1">{vibe.title}</h3>
                    <p className="text-xs text-gray-600 leading-relaxed">{vibe.description}</p>
                    {onVibeSelect && <button className="mt-2 text-xs bg-indigo-600 text-white px-2 py-1 rounded w-full" onClick={() => onVibeSelect(vibe)}>جزئیات</button>}
                  </div>
                </Popup>
              </Polygon>
            )
          } else if (vibe.centerLat && vibe.centerLng) {
            return (
              <Circle key={`vibe-${vibe.id}`} center={[vibe.centerLat, vibe.centerLng]} radius={500} color="#6366f1" fillColor="#6366f1" fillOpacity={0.4}>
                <Popup>
                  <div className="text-right" dir="rtl">
                    <h3 className="font-bold text-indigo-600 text-sm mb-1">{vibe.title}</h3>
                    <p className="text-xs text-gray-600 leading-relaxed">{vibe.description}</p>
                    {onVibeSelect && <button className="mt-2 text-xs bg-indigo-600 text-white px-2 py-1 rounded w-full" onClick={() => onVibeSelect(vibe)}>جزئیات</button>}
                  </div>
                </Popup>
              </Circle>
            )
          }
          return null;
        })}

      </MapContainer>
    </div>
  );
}
