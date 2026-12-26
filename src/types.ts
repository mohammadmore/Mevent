export type Role = 'USER' | 'ORGANIZER' | 'ADMIN';

export interface User {
  id: number;
  name: string;
  city?: string;
  email?: string;
  phone?: string;
  role: Role;
  preferences: string[]; // e.g., ["#family", "#music"]
  points: number; // For gamification
  website?: string;
  instagram?: string;
  telegram?: string;
  twitter?: string;
  location?: {
    lat: number;
    lng: number;
  };
  coverImage?: string;
  bio?: string;
  organizerType?: 'INDIVIDUAL' | 'CORPORATE';
  createdAt: Date;
}

export interface Hub {
  id: string;
  name: string;
  city?: string;
  description?: string;
  ownerId: string;
  type: 'ARTIST' | 'GALLERY' | 'VENUE';
  followersCount: number;
  createdAt: Date;
}

export interface Event {
  placeId?: number;
  chainId?: number;
  capacity?: number;
  id: number;
  title: string;
  city?: string;
  description?: string;
  startTime?: Date;
  endTime?: Date;
  fuzzyTime?: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  location?: {
    address?: string;
    lat?: number | null;
    lng?: number | null;
  };
  website?: string;
  instagram?: string;
  telegram?: string;
  twitter?: string;
  currency?: string;
  cost: number; // 0 for free
  tags: string[];
  hubIds?: number[];
  galleryUrls?: string[];
  imageUrl?: string;
  ticketUrl?: string;
  bgIcon?: string;
  hubId?: number; // If organized by a Hub
  organizer?: Pick<User, 'id' | 'name'> | null;
  organizerId: number;
  coOrganizerIds?: number[];
  source: 'UGC' | 'CRAWLER'; // User Generated vs Crawler
  status: 'PUBLISHED' | 'CANCELLED' | 'DRAFT';
  advancedDetails?: {
    dressCode?: string;
    parking?: string;
    accessibility?: string;
    ageRestriction?: string;
    foodAndDrink?: string;
    weatherPolicy?: string;
    cancellationPolicy?: string;
    itemsToBring?: string;
    prohibitedItems?: string;
    scheduleDetails?: string;
    speakersOrPerformers?: string;
    networkingOpportunities?: string;
    photographyPolicy?: string;
    merchandise?: string;
    wifiAvailability?: string;
    restrooms?: string;
    securityInfo?: string;
    firstAid?: string;
    publicTransport?: string;
    accommodationOptions?: string;
  };
  createdAt: Date;
}

export type EntityStatus = 'PUBLISHED' | 'CANCELLED' | 'DRAFT';

export interface Place {
  id: number;
  name: string;
  city?: string;
  description?: string;
  type: string;
  workingHours?: string;
  holidays?: string;
  address?: string;
  lat?: number | null;
  lng?: number | null;
  amenities?: string[];
  imageUrl?: string;
  galleryUrls?: string[];
  status: EntityStatus;
  createdAt: Date;
}

export interface Chain {
  id: number;
  name: string;
  city?: string;
  description: string;
  coverImage?: string;
  organizerId: number;
  tags: string[];
  status: EntityStatus;
  createdAt: Date;
}

export interface Flow {
  id: number;
  title: string;
  city?: string;
  description?: string;
  coverImage?: string;
  activeFrom?: Date;
  activeTo?: Date;
  tags: string[]; // These tags act as rules. Anything with these tags is part of the flow.
  status: EntityStatus;
  createdAt: Date;
}

export interface Movie {
  id: number;
  title: string;
  city?: string;
  description: string;
  trailerUrl?: string;
  coverImage?: string;
  durationMinutes?: number;
  tags: string[];
  status: EntityStatus;
  createdAt: Date;
}

export interface Showtime {
  id: number;
  movieId: number;
  placeId: number;
  startTime: Date;
  endTime?: Date;
  price: number;
  capacity?: number;
  ticketsSold?: number;
}

export interface Vibe {
  id: number;
  title: string;
  city?: string;
  description: string;
  areaName?: string;
  polygon?: { lat: number; lng: number }[] | null;
  centerLat?: number | null;
  centerLng?: number | null;
  bestTimeToExperience?: string;
  imageUrls: string[];
  tags: string[];
  status: EntityStatus;
  createdAt: Date;
}
