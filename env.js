window.__env = {
    SUPABASE_URL: 'https://btcnfxoqkddpfhzahhaz.supabase.co',
    SUPABASE_KEY: 'sb_publishable_bppoTX0oooogt3v2qj6zbQ_XSSyOpY2',
    // Chiave pubblica VAPID per le notifiche push (la privata è il secret VAPID_PRIVATE_KEY)
    VAPID_PUBLIC_KEY: 'BDY47SyPEAKCn0XbmaDxjhNHmSySTuFMia27-7VKg75T4svkuSGganf6sKiQRWz5vXBuYZQDSGkCcDwvELTjWR8',
    get GITHUB_TOKEN() { return localStorage.getItem('github_token') || ''; },
};
