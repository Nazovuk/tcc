import { LegalPage } from "@/components/legal-page";

export default function DeletionPage() {
  return <LegalPage title="Account and Data Deletion">
    <section><h2 className="text-lg font-bold text-white">Delete a TCC cloud account</h2><p>When Supabase sign-in is configured, open Settings, select Account, choose Delete TCC cloud account, and type DELETE to confirm. This removes the Supabase profile and authentication account.</p></section>
    <section><h2 className="text-lg font-bold text-white">Clear browser-local TCC data</h2><p>Cloud account deletion does not erase workout, body, photo, or backup data stored in this browser. Export a JSON backup first if needed, then use your browser's site-data controls to clear data for this site.</p></section>
    <section><h2 className="text-lg font-bold text-white">Google Health</h2><p>Google Health is not connected yet, so there is no Google Health connection to revoke in Phase A. Any future connection will provide separate disconnect instructions.</p></section>
  </LegalPage>;
}
