// Frontend server connection settings. Override for other environments before starting Expo.
export const backend_url =  process.env.EXPO_PUBLIC_API_URL?? 'https://ken-pre-extensions-radar.trycloudflare.com/';
