import { LegalPage } from "@/components/legal-page";

export default function DeletionPage() {
  return <LegalPage title="Account and Data Deletion">
    <section><h2 className="text-lg font-bold text-white">Delete a TCC cloud account</h2><p>When Supabase sign-in is configured, open Settings, select Account, choose Delete TCC cloud account, and type DELETE to confirm. The server removes the TCC authentication account and associated cloud records, encrypted AI credentials, saved AI reports and private TCC progress-photo objects. Account deletion does not change data held by external providers.</p></section>
    <section><h2 className="text-lg font-bold text-white">Clear browser-local data and backups</h2><p>Cloud account deletion does not clear this browser&apos;s local TCC state, pending local sync markers or backup files that you previously exported. Export a JSON backup first if needed, then use Settings for the available local-data control or your browser&apos;s site-data controls.</p></section>
    <section><h2 className="text-lg font-bold text-white">Google Health and other external providers</h2><p>TCC&apos;s Google Health connection record is part of the TCC account data and is removed with the account. This does not delete source data held by Google or revoke authorizations outside TCC. Disconnect or revoke external provider access through the relevant provider&apos;s account controls when required.</p></section>
  </LegalPage>;
}
