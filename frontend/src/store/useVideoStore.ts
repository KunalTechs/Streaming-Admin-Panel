import { create } from 'zustand';
import { Video } from '../types/video.types';
import { Category } from '../types/category.types';

interface VideoStoreState {
  videos: Video[];
  selectedCategory: string;
  searchQuery: string;
  setVideos: (videos: Video[]) => void;
  setSelectedCategory: (categoryId: string) => void;
  setSearchQuery: (query: string) => void;
}

export const useVideoStore = create<VideoStoreState>((set) => ({
  videos: [],
  selectedCategory: '',
  searchQuery: '',
  setVideos: (videos) => set({ videos }),
  setSelectedCategory: (categoryId) => set({ selectedCategory: categoryId }),
  setSearchQuery: (query) => set({ searchQuery: query }),
}));

interface CategoryStoreState {
  categories: Category[];
  setCategories: (categories: Category[]) => void;
}

export const useCategoryStore = create<CategoryStoreState>((set) => ({
  categories: [],
  setCategories: (categories) => set({ categories }),
}));
