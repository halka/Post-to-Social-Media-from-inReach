/**
 * Reverse geocoding with OpenStreetMap's Nominatim, for the Bluesky link card.
 * Usage policy: https://operations.osmfoundation.org/policies/nominatim/
 * (identify the app in User-Agent, at most one request per second; one post
 * makes one request).
 */

const ENDPOINT = 'https://nominatim.openstreetmap.org/reverse';
const USER_AGENT = 'Post-to-Social-Media-from-inReach';

export interface PlaceName {
	/** The landmark's name ("銀の鈴広場"), or null when the point has none. */
	landmark: string | null;
	/** The address from the largest area to the smallest: "千代田区丸の内一丁目". */
	address: string;
	/** "landmark（address）", or the address alone when there is no landmark. */
	label: string;
}

/** Address parts, largest first. The first that exists of a group is used. The road is left out: in Japan it is often unnamed or a stairway. */
const ADDRESS_ORDER: string[][] = [
	['province', 'state'],
	['county'],
	['city', 'town', 'village', 'municipality'],
	['city_district', 'suburb'],
	['quarter'],
	['neighbourhood', 'hamlet'],
];

/** Detail levels to try, finest first: street level, then city level. Open sea has neither. */
const ZOOMS = [16, 10];

/** The name of the thing at the point, or null (also when the lookup fails). */
export async function lookupPlaceName(
	latitude: number,
	longitude: number,
	fetcher: typeof fetch = fetch,
	language = 'ja',
): Promise<PlaceName | null> {
	for (const zoom of ZOOMS) {
		try {
			const url = new URL(ENDPOINT);
			url.search = new URLSearchParams({
				format: 'jsonv2',
				lat: String(latitude),
				lon: String(longitude),
				zoom: String(zoom),
				addressdetails: '1',
				'accept-language': language,
			}).toString();
			const response = await fetcher(url, {
				headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
				signal: AbortSignal.timeout(5000),
			});
			if (!response.ok) return null; // a server error or rate limit: another request would not help
			const place = toPlaceName(await response.json());
			if (place) return place;
		} catch {
			return null;
		}
	}
	return null;
}

/** Pick the landmark and the address out of a Nominatim reverse result. */
export function toPlaceName(data: any): PlaceName | null {
	if (!data || data.error) return null;
	const a = data.address ?? {};
	let parts: string[] = [];
	for (const keys of ADDRESS_ORDER) {
		const value = keys.map((k) => a[k]).find((v) => typeof v === 'string' && v);
		if (value && !parts.includes(value)) parts.push(value);
	}
	// "大崎" is already in "大崎三丁目": drop a part that the next one starts with.
	parts = parts.filter((part, i) => !parts[i + 1]?.startsWith(part));
	// A building or a facility has a name; a plain road or house does not.
	const landmark = typeof data.name === 'string' && data.name ? data.name : null;
	// Japanese is written without spaces; other languages are separated.
	const address = parts.join(/[^\x00-\x7f]/.test(parts.join('')) ? '' : ', ');
	if (!landmark && !address) return null;
	const label = landmark && address && !address.includes(landmark) ? `${landmark}（${address}）` : landmark || address;
	return { landmark, address, label };
}
