export const PLACE_TYPES = [
  { value: 'CAFE', label: 'کافه' },
  { value: 'RESTAURANT', label: 'رستوران' },
  { value: 'BOOKSTORE', label: 'کتاب‌فروشی' },
  { value: 'CONCEPT_STORE', label: 'کانسپت استور' },
  { value: 'CINEMA', label: 'سینما' },
  { value: 'THEATER', label: 'تئاتر' },
  { value: 'MUSEUM', label: 'موزه' },
  { value: 'ESCAPE_ROOM', label: 'اتاق فرار' },
  { value: 'BOARD_GAME_CAFE', label: 'کافه بازی (بردگیم)' },
  { value: 'COWORKING', label: 'فضای کار اشتراکی' },
  { value: 'PARK', label: 'پارک و فضای سبز' },
  { value: 'ART_GALLERY', label: 'گالری هنری' },
  { value: 'OTHER', label: 'سایر' },
];

/** Imported places can have a type in plain Persian, which is shown as it is. */
export const placeTypeLabel = (type: string | null | undefined) =>
  PLACE_TYPES.find((t) => t.value === type?.toUpperCase())?.label ?? type ?? '';
