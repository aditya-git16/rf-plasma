import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "outline" | "text" };

export function Button({ variant = "text", className, type = "button", ...rest }: Props) {
  const cls = variant === "outline" ? "btn-outline" : "btn-text";
  return <button type={type} className={className ? `${cls} ${className}` : cls} {...rest} />;
}
