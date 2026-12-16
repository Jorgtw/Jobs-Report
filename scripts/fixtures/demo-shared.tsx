import React from 'react';
export const inputClasses = 'w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-slate-700';
export const modalClasses = 'bg-slate-50 sm:rounded-3xl p-4 sm:p-8 w-full h-full sm:h-auto sm:max-w-4xl relative z-10 shadow-2xl overflow-y-auto sm:max-h-[95vh]';
export const FullWidthField = ({label,children,className=''}: {label:string;children:React.ReactNode;className?:string}) => <div className={`flex flex-col gap-1 ${className}`}><label className="text-xs font-bold text-slate-500">{label}</label>{children}</div>;
export const canUserAccessProject = () => true;
