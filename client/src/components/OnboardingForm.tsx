"use client";

import { useState } from 'react';
import { useAuth, useUser } from '@clerk/nextjs';
import { useRouter } from 'next/navigation';
import { LoaderCircle, ShieldCheck, UserRound } from 'lucide-react';

const departments = [
  ['network', 'Network'],
  ['identity', 'Identity'],
  ['endpoint', 'Endpoint'],
  ['business_apps', 'Business Apps'],
];

const genders = [
  ['woman', 'Woman'],
  ['man', 'Man'],
  ['non_binary', 'Non-binary'],
  ['prefer_not_to_say', 'Prefer not to say'],
];

export default function OnboardingForm({ initialName }: { initialName: string }) {
  const [name, setName] = useState(initialName);
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('');
  const [department, setDepartment] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const { getToken } = useAuth();
  const { user } = useUser();
  const router = useRouter();

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSaving(true);
    try {
      const token = await getToken();
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000'}/profile`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name, age: Number(age), gender, department }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save your profile.');
      await user?.reload();
      router.replace('/dashboard');
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Unable to save your profile.');
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="app-panel w-full max-w-2xl rounded-3xl p-6 shadow-2xl sm:p-9">
      <div className="mb-7 flex items-start gap-4">
        <div className="rounded-2xl bg-indigo-400/10 p-3 text-indigo-200 ring-1 ring-indigo-300/20"><UserRound size={24} /></div>
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.15em] text-indigo-200"><ShieldCheck size={14} /> Required account setup</div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Complete your profile</h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">Add these details to continue to Frigga Cloud Labs. All fields are required.</p>
        </div>
      </div>

      {error && <p role="alert" className="mb-5 rounded-xl border border-rose-400/20 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p>}

      <div className="grid gap-5 sm:grid-cols-2">
        <label className="sm:col-span-2">
          <span className="mb-2 block text-sm font-medium text-slate-200">Full name</span>
          <input required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className="app-input w-full rounded-xl px-4 py-3 text-white" placeholder="Your full name" />
        </label>
        <label>
          <span className="mb-2 block text-sm font-medium text-slate-200">Age</span>
          <input required type="number" min={13} max={120} value={age} onChange={(event) => setAge(event.target.value)} className="app-input w-full rounded-xl px-4 py-3 text-white" placeholder="Age" />
        </label>
        <label>
          <span className="mb-2 block text-sm font-medium text-slate-200">Department</span>
          <select required value={department} onChange={(event) => setDepartment(event.target.value)} className="app-input w-full rounded-xl px-4 py-3 text-white">
            <option value="" disabled>Select a department</option>
            {departments.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>

      <fieldset className="mt-5">
        <legend className="mb-3 text-sm font-medium text-slate-200">Gender</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {genders.map(([value, label]) => (
            <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3 text-sm transition ${gender === value ? 'border-indigo-300/50 bg-indigo-400/10 text-white' : 'border-white/10 bg-black/20 text-slate-300 hover:border-white/20'}`}>
              <input required type="radio" name="gender" value={value} checked={gender === value} onChange={(event) => setGender(event.target.value)} className="accent-indigo-400" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <button type="submit" disabled={saving} className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-blue-500 px-5 py-3.5 font-semibold text-white shadow-lg shadow-indigo-950/40 transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60">
        {saving && <LoaderCircle size={18} className="animate-spin" />}
        {saving ? 'Saving profile…' : 'Save and continue'}
      </button>
      <p className="mt-4 text-center text-xs text-slate-500">You’ll be able to access the app after your details are saved.</p>
    </form>
  );
}
