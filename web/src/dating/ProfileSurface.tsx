import type { CSSProperties, ReactNode } from "react";
import catalog from "../../../src/campus/data/club-styles.json";
import type { ClubStyle } from "./clubModel";
import "./profileSurface.css";
export const styleCatalog = catalog;
export function ProfileSurface({
  appearance,
  className = "",
  children,
}: {
  appearance?: ClubStyle | null;
  className?: string;
  children: ReactNode;
}) {
  const palette =
    catalog.palettes.find((p) => p.id === appearance?.palette) ||
    catalog.palettes[0];
  return (
    <div
      className={`${className} ${appearance ? "profile-surface" : ""}`}
      data-palette={appearance?.palette}
      data-pattern={appearance?.pattern || "solid"}
      style={
        appearance
          ? ({
              "--surface-bg": palette.background,
              "--surface-ink": palette.text,
              "--surface-accent": palette.accent,
            } as CSSProperties)
          : undefined
      }
    >
      {appearance && (
        <div
          className={`surface-pattern pattern-${appearance.pattern || "solid"}`}
          aria-hidden="true"
        >
          {appearance.pattern === "emoji" &&
            Array.from({ length: 72 }, (_, i) => (
              <span key={i}>{appearance.emoji || "✨"}</span>
            ))}
        </div>
      )}
      {children}
    </div>
  );
}
