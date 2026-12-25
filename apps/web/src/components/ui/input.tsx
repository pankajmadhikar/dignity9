import type { ComponentPropsWithRef, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

const control = 'min-h-10 w-full min-w-0 rounded-md border border-line bg-white px-3 py-2 text-base placeholder:text-slate-500 disabled:bg-paper aria-invalid:border-rose-600 sm:text-sm';

export function Input({ className, ...props }: ComponentPropsWithRef<'input'>) {
  return <input className={cn(control, className)} {...props} />;
}

export function TextInput(props: ComponentPropsWithRef<'input'>) {
  return <Input {...props} />;
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, 'min-h-20', className)} {...props} />;
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(control, className)} {...props} />;
}
