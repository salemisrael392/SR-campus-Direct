import React from 'react';
import { UNIVERSITY_INFO } from '../data/campusData';
import { TabType } from '../types';

interface FooterProps {
  onTabChange: (tab: TabType) => void;
}

export const Footer: React.FC<FooterProps> = ({ onTabChange }) => {
  return (
    <footer className="mt-auto w-full border-t border-app-border bg-app-nav py-8 text-app-text-secondary">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4 text-xs">
          {/* Left: Brand & Location */}
          <div className="flex items-center gap-3">
            <img
              src={UNIVERSITY_INFO.logoUrl}
              alt="SR University"
              className="h-7 w-auto object-contain brightness-200"
            />
            <div className="flex items-center gap-2 text-app-text-secondary">
              <span className="font-semibold text-app-text">{UNIVERSITY_INFO.name}</span>
              <span>&bull;</span>
              <span>Warangal, Telangana</span>
              <span className="hidden sm:inline text-slate-500">Ananthasagar, Hasanparthy</span>
            </div>
          </div>

          {/* Center: Quick navigation links */}
          <div className="flex flex-wrap items-center gap-4 text-app-text-muted">
            <button
              onClick={() => onTabChange('explore')}
              className="transition-colors hover:text-app-text"
            >
              Campus Map
            </button>
            <button
              onClick={() => onTabChange('wayfinder')}
              className="transition-colors hover:text-app-text"
            >
              Directions
            </button>
            <button
              onClick={() => onTabChange('timetable')}
              className="transition-colors hover:text-app-text"
            >
              Timetable
            </button>
            <button
              onClick={() => onTabChange('directory')}
              className="transition-colors hover:text-app-text"
            >
              Directory
            </button>
            <a
              href={`tel:${UNIVERSITY_INFO.emergencyPhone}`}
              className="text-red-400 hover:text-red-300 font-semibold"
            >
              SOS: {UNIVERSITY_INFO.emergencyPhone}
            </a>
          </div>

          {/* Right: Official Portal Link */}
          <div className="text-app-text-muted text-[11px]">
            Official SR University Navigation Portal &copy; {new Date().getFullYear()}
          </div>
        </div>
      </div>
    </footer>
  );
};
