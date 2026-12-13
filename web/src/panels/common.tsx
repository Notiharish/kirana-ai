import {useEffect,useRef,type ReactNode} from 'react';
import type {Command} from '../model';

export type Stage = (command:Command,summary:string)=>void;
export function Card({title,actions,children}:{title:string;actions?:ReactNode;children:ReactNode}) {
  return <section className="card"><div className="card-title"><h2>{title}</h2>{actions}</div>{children}</section>;
}
export function Modal({title,onClose,children,disableClose=false}:{title:string;onClose:()=>void;children:ReactNode;disableClose?:boolean}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(()=>{const element=dialog.current;element?.showModal();return ()=>element?.close();},[]);
  return <dialog ref={dialog} onCancel={event=>{if(disableClose)event.preventDefault();else onClose();}} aria-label={title}><div className="card-title"><h2>{title}</h2><button type="button" className="quiet" onClick={onClose} aria-label="Close" disabled={disableClose}>×</button></div>{children}</dialog>;
}
