// Loads the sign-in library and starts the portal on this page.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/+esm';
import { PORTAL_CONFIG } from './config.js';
import { start } from './app.js?v=108';

const root = document.getElementById('portal');
start({ createClient, cfg: PORTAL_CONFIG, root, lang: document.documentElement.lang === 'ar' ? 'ar' : 'en' });
