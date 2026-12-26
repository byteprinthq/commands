import { cn } from '@pterodactyl/sdk';
import type { ButtonHTMLAttributes, ReactNode } from 'react';

const Plain = ({ label, className, children, ...rest }: { label: string; children: ReactNode } & ButtonHTMLAttributes<HTMLButtonElement>) => (
    <button type='button' aria-label={label} title={label} className={cn('cmdt-plain', className)} {...rest}>
        {children}
    </button>
);

export default Plain;
