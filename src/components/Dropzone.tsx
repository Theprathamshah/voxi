import { FileVideo } from 'lucide-react';

interface DropzoneProps {
  disabled: boolean;
  onFileSelected: (file: File) => void;
}

export function Dropzone({ disabled, onFileSelected }: DropzoneProps) {
  return (
    <div className="border-2 border-dashed border-zinc-800 hover:border-zinc-700/80 transition rounded-xl p-10 flex flex-col items-center justify-center gap-4 bg-zinc-950/40 hover:bg-zinc-950/70 cursor-pointer relative group">
      <input
        id="video-upload"
        type="file"
        accept="video/mp4"
        onChange={(e) => {
          const selected = e.target.files?.[0];
          if (selected) onFileSelected(selected);
          e.target.value = ''; // allow re-selecting the same file
        }}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        disabled={disabled}
      />
      <div className="p-4 bg-zinc-900 border border-zinc-800 rounded-2xl group-hover:scale-105 transition duration-300 shadow-md">
        <FileVideo className="w-8 h-8 text-zinc-400 group-hover:text-emerald-400 transition" />
      </div>
      <div className="text-center max-w-sm">
        <p className="font-semibold text-sm text-zinc-200 group-hover:text-emerald-400 transition">Drag & drop or click to upload video</p>
        <p className="text-xs text-zinc-500 mt-1.5">Supports MP4 format. Denoising, conversion, and exporting happen instantly inside your browser.</p>
      </div>
    </div>
  );
}
