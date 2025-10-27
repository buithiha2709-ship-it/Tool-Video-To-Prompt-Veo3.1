
import React from 'react';
import type { StepState } from '../types';
import { CheckCircleIcon, DownloadIcon, LoaderIcon, PlayIcon } from './icons';

interface StepProps {
  stepNumber: number;
  title: string;
  description: string;
  state: StepState;
  onStart: () => void;
  onDownload: () => void;
  isDisabled: boolean;
  children?: React.ReactNode;
}

const Step: React.FC<StepProps> = ({
  stepNumber,
  title,
  description,
  state,
  onStart,
  onDownload,
  isDisabled,
  children,
}) => {
  const { status, result } = state;

  const renderStatusIndicator = () => {
    switch (status) {
      case 'loading':
        return <LoaderIcon className="w-6 h-6 text-indigo-400 animate-spin" />;
      case 'completed':
        return <CheckCircleIcon className="w-6 h-6 text-green-400" />;
      case 'error':
        return (
          <span className="text-red-400 font-bold text-sm">Lỗi</span>
        );
      default:
        return <div className="w-6 h-6 border-2 border-gray-500 rounded-full"></div>;
    }
  };

  return (
    <div className="bg-gray-800/50 backdrop-blur-sm p-6 rounded-2xl border border-gray-700 shadow-lg transition-all duration-300">
      <div className="flex items-center gap-4 mb-4">
        <div className="flex-shrink-0 w-12 h-12 bg-gray-700 rounded-full flex items-center justify-center text-xl font-bold text-indigo-400">
          {stepNumber}
        </div>
        <div>
          <h3 className="text-xl font-bold text-white">{title}</h3>
          <p className="text-gray-400 text-sm">{description}</p>
        </div>
        <div className="ml-auto">{renderStatusIndicator()}</div>
      </div>

      {children && <div className="my-4">{children}</div>}

      {status === 'pending' && (
        <button
          onClick={onStart}
          disabled={isDisabled || status === 'loading'}
          className="w-full flex items-center justify-center gap-2 bg-indigo-600 text-white font-semibold py-3 px-4 rounded-lg hover:bg-indigo-500 disabled:bg-gray-600 disabled:cursor-not-allowed transition-colors"
        >
          <PlayIcon className="w-5 h-5" />
          Bắt đầu
        </button>
      )}

      {status === 'loading' && (
        <div className="text-center text-indigo-300 py-3">
          <p>Đang phân tích, vui lòng chờ...</p>
        </div>
      )}

      {status === 'completed' && (
        <div>
          <textarea
            readOnly
            value={result}
            className="w-full h-48 bg-gray-900 border border-gray-600 rounded-lg p-3 text-gray-300 font-mono text-sm focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition"
            placeholder="Kết quả sẽ hiển thị ở đây..."
          />
          <button
            onClick={onDownload}
            className="mt-3 w-full flex items-center justify-center gap-2 bg-green-600 text-white font-semibold py-3 px-4 rounded-lg hover:bg-green-500 transition-colors"
          >
            <DownloadIcon className="w-5 h-5" />
            Tải về file (.txt)
          </button>
        </div>
      )}

      {status === 'error' && (
        <div>
            <textarea
                readOnly
                value={result}
                className="w-full h-48 bg-red-900/20 border border-red-500 rounded-lg p-3 text-red-300 font-mono text-sm"
                placeholder="Chi tiết lỗi..."
            />
        </div>
      )}
    </div>
  );
};

export default Step;
