"use client";
// Adapted from the supplied Hyperiux Vault LinkButton, https://vault.hyperiux.com
import { ArrowRight, type LucideIcon } from "lucide-react";
import {
  useState,
  type CSSProperties,
  type ComponentPropsWithoutRef,
  type ReactNode,
} from "react";

type Common = {
  children?: ReactNode;
  btnText?: string;
  mobileText?: string;
  icon?: LucideIcon;
  showIcon?: boolean;
  textColor?: string;
  hoverColor?: string;
  clickedColor?: string;
  underlineHeight?: number;
  transitionDuration?: number;
  compact?: boolean;
};
type Props = Common &
  (
    | (ComponentPropsWithoutRef<"a"> & {
        href: string;
        disableNavigation?: boolean;
      })
    | (ComponentPropsWithoutRef<"button"> & {
        href?: never;
        disableNavigation?: never;
      })
  );
export default function LinkButton({
  children,
  btnText,
  mobileText,
  icon: Icon = ArrowRight,
  showIcon = true,
  textColor,
  hoverColor,
  clickedColor,
  underlineHeight = 1.5,
  transitionDuration = 0.5,
  compact,
  className = "",
  style,
  disableNavigation,
  ...props
}: Props) {
  const [pressed, toggle] = useState(false);
  const merged: CSSProperties & Record<string, unknown> = {
    "--link-text-color": textColor || "var(--ink)",
    "--link-hover-color": hoverColor || "var(--sl-accent)",
    "--link-clicked-color": clickedColor || "var(--sl-accent)",
    "--underline-height": underlineHeight + "px",
    "--transition-duration": transitionDuration + "s",
    ...style,
  };
  const common = {
    className: "vaultLink " + className,
    style: merged,
    "data-compact": compact,
    "data-tapped": pressed,
  };
  const label = btnText ?? children;
  const content = (
    <>
      <span className="vaultLine">
        {mobileText ? (
          <>
            <span className="wideText">{label}</span>
            <span className="tapText">{mobileText}</span>
          </>
        ) : (
          label
        )}
      </span>
      {showIcon && <Icon aria-hidden="true" className="vaultArrow" />}
    </>
  );
  if (props.href !== undefined)
    return (
      <a
        {...props}
        {...common}
        onClick={(event) => {
          toggle(!pressed);
          if (disableNavigation) event.preventDefault();
          props.onClick?.(event);
        }}
      >
        {content}
      </a>
    );
  return (
    <button
      {...props}
      {...common}
      onClick={(event) => {
        toggle(!pressed);
        props.onClick?.(event);
      }}
    >
      {content}
    </button>
  );
}
