import { useEffect, useState } from 'react';
import { Award, Briefcase, ExternalLink, Globe, Linkedin, Mail, MapPin, Star } from 'lucide-react';
import { InteractiveCard } from './InteractiveCard';

interface DeveloperReview {
  id: number;
  rating: number;
  project: string;
  comment: string;
  author: string;
  submittedAt: string;
}

interface DeveloperProfileData {
  name: string;
  username: string;
  tagline: string;
  location: string;
  freelancerUrl: string;
  linkedinUrl: string;
  overallRating: number;
  reviewCount: number;
  completionRatePct: number;
  onBudgetPct: number;
  onTimePct: number;
  categoryRatings: {
    quality: number;
    communication: number;
    expertise: number;
    professionalism: number;
    hireAgain: number;
  };
  skills: string[];
  bio: string;
  reviews: DeveloperReview[];
  source: 'live' | 'snapshot';
}

const PROFILE_IMAGE_PATH = '/assets/aistudio/WhatsApp_Image_2026-11-08_at_4.35.42_PM_1ab9c0eb.jpeg';
const FREELANCER_URL = 'https://www.freelancer.com/u/BilalSeoplogo';
const LINKEDIN_URL = 'https://www.linkedin.com/in/bilal-iqbal-jutt/';
const EMAIL_ADDRESS = 'bilalwrite24@gmail.com';

const INITIAL_PROFILE: DeveloperProfileData = {
  name: 'Bilal Iqbal',
  username: 'BilalSeoplogo',
  tagline: 'MSc Mathematics Researcher & Digital Marketing / SEO Specialist',
  location: 'Khanewal, Pakistan',
  freelancerUrl: FREELANCER_URL,
  linkedinUrl: LINKEDIN_URL,
  overallRating: 4.62,
  reviewCount: 13,
  completionRatePct: 100,
  onBudgetPct: 100,
  onTimePct: 99.5,
  categoryRatings: {
    quality: 4.65,
    communication: 4.6,
    expertise: 4.67,
    professionalism: 4.65,
    hireAgain: 4.54,
  },
  skills: [
    'Stochastic Modeling',
    'Monte Carlo Simulation',
    'Technical SEO',
    'Search Engine Marketing',
    'Social Media Strategy',
    'WordPress',
    'Data Analytics',
    'Lead Generation',
  ],
  bio: "MSc Mathematics researcher behind StockSim AI's Geometric Brownian Motion & Monte Carlo engine, paired with 4+ years of freelance experience helping businesses grow through SEO, social media marketing, and data-driven analytics.",
  reviews: [
    {
      id: 21990350,
      rating: 5,
      project: 'Appointment Setter – Recurring Commissions Selling AI Services',
      comment:
        'Bilal was good to work with and communicate with and delivered his part of the project. Even though we didn’t agree on everything on how to do it we were still able to communicate and work together to make things work out.',
      author: 'Daniel',
      submittedAt: '2026-03-19',
    },
    {
      id: 21685351,
      rating: 5,
      project: 'YouTube SEO and Ad Specialist',
      comment:
        'Bilal is very professional and knowledgable. He is quite responsive and did the SEO before the projected time. I would really like to recommend him for his due diligence and would like to work again soon.',
      author: 'Preeti',
      submittedAt: '2025-07-19',
    },
    {
      id: 21638267,
      rating: 5,
      project: 'Social Media Marketing Manager',
      comment:
        "Bilal did a great job. I'm really happy. We want to work together in the future. He kept his word.",
      author: 'James Anderson',
      submittedAt: '2025-06-17',
    },
    {
      id: 21241559,
      rating: 5,
      project: 'YouTube Video Ranking Expert Needed',
      comment: 'good seller will be back',
      author: 'Peter-John',
      submittedAt: '2024-10-25',
    },
    {
      id: 21240231,
      rating: 5,
      project: 'Facebook Group Creation and Monetization',
      comment: 'Great job and great experience',
      author: 'Spencer',
      submittedAt: '2024-10-25',
    },
  ],
  source: 'snapshot',
};

export function DeveloperView() {
  const [profile, setProfile] = useState<DeveloperProfileData>(INITIAL_PROFILE);

  useEffect(() => {
    let active = true;
    fetch('/api/developer-profile')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DeveloperProfileData | null) => {
        if (active && data && data.username) {
          setProfile(data);
        }
      })
      .catch(() => {
        // Retain verified snapshot silently if offline
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      {/* Developer Hero Profile Card */}
      <InteractiveCard className="p-6">
        <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <div className="h-32 w-32 sm:h-36 sm:w-36 overflow-hidden rounded-xl border border-white/15 bg-slate-100 shrink-0 shadow-lg shadow-black/40">
              <img
                src={PROFILE_IMAGE_PATH}
                alt="Bilal Iqbal portrait"
                className="h-full w-full object-cover object-top"
              />
            </div>

            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                <span>Project Author &amp; Developer</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3 text-blue-400" />
                  {profile.location}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-blue-300">@{profile.username}</span>
              </div>

              <h2 className="font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                {profile.name}
              </h2>

              <p className="text-sm font-medium text-violet-300">{profile.tagline}</p>

              <p className="text-xs leading-relaxed text-slate-300">{profile.bio}</p>
            </div>
          </div>

          {/* Primary External Links */}
          <div className="flex flex-wrap gap-2.5 md:flex-col md:items-stretch shrink-0">
            <a
              href={profile.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-blue-600 to-violet-600 px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-blue-600/25 transition-all hover:from-blue-500 hover:to-violet-500 whitespace-nowrap"
            >
              <Linkedin className="h-3.5 w-3.5" />
              <span>LinkedIn Profile</span>
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>

            <a
              href={profile.freelancerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-500/35 bg-blue-500/12 px-4 py-2.5 text-xs font-semibold text-blue-200 transition-colors hover:border-blue-400/60 hover:bg-blue-500/20 whitespace-nowrap"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>Freelancer Reviews</span>
              <ExternalLink className="h-3 w-3 opacity-80" />
            </a>

            <a
              href={`mailto:${EMAIL_ADDRESS}`}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-white/[0.1] bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-blue-400/40 hover:bg-blue-500/10 whitespace-nowrap"
            >
              <Mail className="h-3.5 w-3.5" />
              <span>{EMAIL_ADDRESS}</span>
            </a>
          </div>
        </div>
      </InteractiveCard>

      {/* Freelancer Reputation Metrics Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">Freelancer Rating</div>
          <div className="mt-1.5 flex items-baseline gap-1.5 font-mono text-xl font-semibold text-white tabular-nums">
            <span>{profile.overallRating.toFixed(2)}</span>
            <span className="text-xs font-normal text-amber-400">/ 5.0 ★</span>
          </div>
          <div className="mt-1 font-mono text-xs text-slate-400">
            {profile.reviewCount} verified reviews
          </div>
        </InteractiveCard>

        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">Completion Rate</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-emerald-400 tabular-nums">
            {profile.completionRatePct}%
          </div>
          <div className="mt-1 font-mono text-xs text-slate-400">
            Expertise: {profile.categoryRatings.expertise.toFixed(2)} / 5
          </div>
        </InteractiveCard>

        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">On-Budget Delivery</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-blue-300 tabular-nums">
            {profile.onBudgetPct}%
          </div>
          <div className="mt-1 font-mono text-xs text-slate-400">
            Quality: {profile.categoryRatings.quality.toFixed(2)} / 5
          </div>
        </InteractiveCard>

        <InteractiveCard hoverLift className="p-4">
          <div className="text-xs text-slate-400">On-Time Delivery</div>
          <div className="mt-1.5 font-mono text-xl font-semibold text-violet-300 tabular-nums">
            {profile.onTimePct}%
          </div>
          <div className="mt-1 font-mono text-xs text-slate-400">
            Professionalism: {profile.categoryRatings.professionalism.toFixed(2)} / 5
          </div>
        </InteractiveCard>
      </div>

      {/* Verified Client Reviews & LinkedIn Recommendations */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        <InteractiveCard className="p-5 lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3.5">
            <div>
              <h3 className="font-display text-base font-semibold text-white">
                Verified Freelancer Client Reviews
              </h3>
              <p className="text-xs text-slate-400">
                Public client feedback from{' '}
                <a
                  href={profile.freelancerUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-300 hover:underline"
                >
                  freelancer.com/u/{profile.username}
                </a>{' '}
                · {profile.source === 'live' ? 'Live Sync' : 'Verified Record'}
              </p>
            </div>
            <a
              href={profile.freelancerUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-300 hover:text-blue-200 hover:underline whitespace-nowrap"
            >
              <span>All {profile.reviewCount} reviews</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {profile.reviews.map((rev) => (
              <article key={rev.id} className="py-4 first:pt-1 last:pb-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {rev.project}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-slate-400">
                      <span>{rev.author}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{rev.submittedAt}</span>
                    </div>
                  </div>
                  <div
                    className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-amber-400 tabular-nums shrink-0"
                    aria-label={`${rev.rating} out of 5 stars`}
                  >
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                    <span>{rev.rating.toFixed(1)}</span>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  &ldquo;{rev.comment}&rdquo;
                </p>
              </article>
            ))}
          </div>
        </InteractiveCard>

        <div className="space-y-6 lg:col-span-5">
          {/* LinkedIn & Recommendations Card */}
          <InteractiveCard className="p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-500/15 text-blue-400 shrink-0">
                <Linkedin className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-semibold text-white">
                  LinkedIn &amp; Endorsements
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  Connect on LinkedIn to view professional background, academic milestones in MSc Mathematics, peer endorsements, and client recommendations.
                </p>
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <a
                    href={profile.linkedinUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-500/12 px-3.5 py-2 text-xs font-medium text-blue-200 transition-colors hover:border-blue-400/60 hover:bg-blue-500/20"
                  >
                    <span>View LinkedIn Profile</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                  <span className="font-mono text-[11px] text-slate-400">
                    /in/bilal-iqbal-jutt
                  </span>
                </div>
              </div>
            </div>
          </InteractiveCard>

          {/* Academic & Freelancer Highlights */}
          <InteractiveCard className="p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Award className="h-4 w-4 text-violet-400" />
              <h3 className="font-display text-base font-semibold text-white">
                Research &amp; Expertise Focus
              </h3>
            </div>

            <div className="space-y-3 border-t border-white/[0.06] pt-3 text-xs">
              <div>
                <div className="font-medium text-slate-200">
                  MSc Mathematics — Quantitative Modeling
                </div>
                <p className="mt-0.5 leading-relaxed text-slate-400">
                  Designed StockSim AI around exact Itô discretization, Box-Muller normal sampling, Antithetic Variates variance reduction, MLE parameter estimation, and Black-Scholes-Merton analytics.
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1.5 font-medium text-slate-200">
                  <Briefcase className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Freelance &amp; Digital Growth ({profile.reviewCount} Completed Jobs)</span>
                </div>
                <p className="mt-0.5 leading-relaxed text-slate-400">
                  4+ years delivering Technical SEO, YouTube ranking, social media growth, and WordPress execution with a {profile.completionRatePct}% completion record.
                </p>
              </div>
            </div>

            <div className="border-t border-white/[0.06] pt-3">
              <div className="mb-2 text-[11px] font-medium text-slate-400">
                Core Disciplines
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1.5 text-xs text-slate-300">
                {profile.skills.map((skill, idx) => (
                  <span key={skill} className="inline-flex items-center gap-3">
                    <span>{skill}</span>
                    {idx < profile.skills.length - 1 && (
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                    )}
                  </span>
                ))}
              </div>
            </div>
          </InteractiveCard>
        </div>
      </div>
    </div>
  );
}
