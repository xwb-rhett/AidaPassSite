import {useRef} from 'react';
export function useSubmissionKey(){
  const current=useRef({fingerprint:'',key:''});
  return (payload:unknown)=>{const fingerprint=JSON.stringify(payload);if(current.current.fingerprint!==fingerprint)current.current={fingerprint,key:crypto.randomUUID()};return current.current.key;};
}
