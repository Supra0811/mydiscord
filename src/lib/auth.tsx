import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  Capacitor,
} from '@capacitor/core';
import {
  FirebaseAuthentication,
} from '@capacitor-firebase/authentication';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import type { Profile } from './models';

type AuthContextValue = { user: User|null; profile: Profile|null; loading: boolean; login: (email:string,password:string)=>Promise<void>; signup:(email:string,password:string)=>Promise<void>; google:()=>Promise<void>; resetPassword:(email:string)=>Promise<void>; logout:()=>Promise<void>; saveProfile:(username:string,displayName:string)=>Promise<void> };
const AuthContext = createContext<AuthContextValue|null>(null);
export function AuthProvider({children}:{children:ReactNode}) {
  const [user,setUser]=useState<User|null>(null); const [profile,setProfile]=useState<Profile|null>(null); const [loading,setLoading]=useState(true);
  useEffect(()=>onAuthStateChanged(auth,u=>{setUser(u);setLoading(true);if(!u){setProfile(null);setLoading(false);}}),[]);
  useEffect(()=>{if(!user){setProfile(null);return;}return onSnapshot(doc(db,'users',user.uid),snap=>{setProfile(snap.exists()?snap.data() as Profile:null);setLoading(false);},()=>setLoading(false));},[user]);
  const saveProfile=async(username:string,displayName:string)=>{const normalized=username.trim().toLowerCase(); if(!/^[a-z0-9_]{3,24}$/.test(normalized))throw new Error('Use de 3 a 24 caracteres: letras, números e _.'); const current=auth.currentUser;if(!current)throw new Error('Sessão expirada.'); const ref=doc(db,'usernames',normalized); const existing=await getDoc(ref); if(existing.exists()&&existing.data().uid!==current.uid)throw new Error('Esse username já está em uso.'); await setDoc(ref,{uid:current.uid,createdAt:serverTimestamp()}); await setDoc(doc(db,'users',current.uid),{uid:current.uid,username:normalized,usernameLower:normalized,displayName:displayName.trim()||normalized,photoURL:current.photoURL,status:'online',createdAt:serverTimestamp()},{merge:true});};
  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        login: async (e, p) => {
          await signInWithEmailAndPassword(auth, e, p);
        },
        signup: async (e, p) => {
          await createUserWithEmailAndPassword(auth, e, p);
        },
        google: async () => {
          if (Capacitor.isNativePlatform()) {
            const result = await FirebaseAuthentication.signInWithGoogle();
            const idToken = result.credential?.idToken;
            if (!idToken) {
              throw new Error('Não foi possível obter o token da conta Google.');
            }
            const credential = GoogleAuthProvider.credential(idToken);
            await signInWithCredential(auth, credential);
            return;
          }
          await signInWithPopup(auth, googleProvider);
        },
        resetPassword: async (email) => {
          await sendPasswordResetEmail(auth, email.trim());
        },
        logout: async () => {
          if (Capacitor.isNativePlatform()) {
            await FirebaseAuthentication.signOut();
          }
          await signOut(auth);
        },
        saveProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth=()=>{const context=useContext(AuthContext);if(!context)throw new Error('useAuth precisa de AuthProvider');return context;};