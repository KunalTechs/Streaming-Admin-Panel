import { create } from 'zustand';
import { Category } from '../types/category.types';

interface CategoryStoreState {
  categories: Category[];
  setCategories: (categories: Category[]) => void;
}

export const useCategoryStore = create<CategoryStoreState>((set) => ({
  categories: [],
  setCategories: (categories) => set({ categories }),
}));
