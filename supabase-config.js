/* =============================================
   BETBLAZE – Supabase Client Configuration
   ============================================= */

const SUPABASE_URL  = 'https://pqxjjtilqoyhzupoblrl.supabase.co';
const SUPABASE_KEY  = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBxeGpqdGlscW95aHp1cG9ibHJsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA5Mzg2NDgsImV4cCI6MjA5NjUxNDY0OH0.qd72gDj7BOuQ0fTZUStjsmwtGQqzBeFzBuwH_-oz77A';

// createClient is exposed by the UMD bundle loaded via CDN in index.html
const { createClient } = window.supabase;
window.supabaseClient  = createClient(SUPABASE_URL, SUPABASE_KEY);

console.log('%c🗄  Supabase connected', 'color:#22d3ee;font-weight:bold;');

// Razorpay API Sandbox Key Configuration
window.RAZORPAY_KEY_ID = 'rzp_test_demo123456';

