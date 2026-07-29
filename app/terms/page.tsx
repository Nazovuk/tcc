import { LegalPage } from "@/components/legal-page";

export default function TermsPage() {
  return <LegalPage title="Terms of Use">
    <p>Last updated: 29 July 2026. TCC is a personal fitness tracking tool provided by Nazov Ventures.</p>
    <section><h2 className="text-lg font-bold text-white">Personal use</h2><p>Use TCC for personal tracking and planning. Training suggestions, estimated calories, and progress indicators are informational and are not medical advice.</p></section>
    <section><h2 className="text-lg font-bold text-white">Your responsibility</h2><p>Exercise within your capabilities and seek qualified medical or coaching advice where appropriate. You are responsible for maintaining backups of browser-local data.</p></section>
    <section><h2 className="text-lg font-bold text-white">Accounts</h2><p>When available, Google sign-in establishes a TCC identity through Supabase. It does not yet enable cloud synchronisation of local workout or body data.</p></section>
    <section><h2 className="text-lg font-bold text-white">Changes</h2><p>The owner may update TCC and these terms as its features develop. Material data-handling changes will be reflected in the privacy policy.</p></section>
  </LegalPage>;
}
