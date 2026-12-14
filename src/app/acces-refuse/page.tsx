import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";

export default function AccessDenied() {
  return (
    <main className="shop-root mx-auto flex max-w-[560px] flex-col gap-4 px-6 py-16">
      <h1 className="m-0 text-[30px] font-bold">Accès non autorisé</h1>
      <p className="m-0 text-muted" lang="fr">
        Votre compte ne permet pas d&apos;ouvrir cette page. Si vous pensez que c&apos;est une erreur, contactez
        l&apos;administrateur.
      </p>
      <p className="m-0 text-muted" lang="ar" dir="rtl">
        حسابك لا يسمح بفتح هذه الصفحة. إذا كنت تعتقد أن هذا خطأ، اتصل بالمسؤول.
      </p>
      <Link href="/" className={buttonClasses("primary", "lg", "self-start text-white hover:text-white")}>
        Retour au catalogue
      </Link>
    </main>
  );
}
