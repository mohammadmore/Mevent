import { HTMLAttributes } from 'react';
import { createPortal } from 'react-dom';

/**
 * A full-screen layer, placed directly in the page body. Inside a blurred (`glass`) card a
 * `fixed` element is measured from that card, so the layer would open under the header.
 */
export function Overlay({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return createPortal(<div dir="rtl" {...props} className={`text-gray-900 dark:text-gray-100 ${className}`} />, document.body);
}
