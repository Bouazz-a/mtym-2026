import type { AuthUser } from "@/types";
import { NAV, isNavMenu, navFor, navPages } from "./navigation";

const user = (role: "admin" | "jury", isJuror = false) =>
  ({ id: "u", email: "u@demo.test", firstName: "U", lastName: "Ser", role, isJuror }) as AuthUser;

describe("navFor", () => {
  it("keeps today's menus before the finale", () => {
    expect(navFor(user("admin"), false)).toEqual(NAV.admin);
  });

  it("files the qualifiers under « Archives » once the finale has started", () => {
    const entries = navFor(user("admin"), true);
    const archives = entries.filter(isNavMenu).find((m) => m.label === "Archives");
    expect(archives?.sections).toEqual([
      {
        title: "Qualifications 2026",
        items: [
          expect.objectContaining({ to: "/archives/tournoi", label: "Tirage des poules" }),
          expect.objectContaining({ to: "/archives/jury", label: "Jury" }),
          expect.objectContaining({ to: "/archives/notes", label: "Notes" }),
          expect.objectContaining({ to: "/archives/resultats", label: "Résultats et classements" }),
        ],
      },
    ]);
  });

  it("offers no qualifier Notes or Résultats outside the archive", () => {
    const outside = navFor(user("admin"), true).filter((e) => !(isNavMenu(e) && e.label === "Archives"));
    const addresses = navPages(outside).map((p) => p.to);
    expect(addresses).not.toContain("/notes");
    expect(addresses).not.toContain("/resultats");
    expect(addresses).toContain("/tournoi");
    expect(navPages(outside).find((p) => p.to === "/tournoi")?.label).toBe("Tirage des deux tours");
  });

  it("leaves the jurors' menu alone", () => {
    expect(navFor(user("jury"), true)).toEqual(NAV.jury);
  });
});
