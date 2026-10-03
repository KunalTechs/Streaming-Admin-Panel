import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Edit3, FolderTree } from 'lucide-react';
import { categoryService } from '../../services/category.service';
import { Category } from '../../types/category.types';
import { Button } from '../../components/common/Button';
import { CategoryModal } from '../../components/category/CategoryModal';
import { useCategoryStore } from '../../store/useCategoryStore';

export const CategoryManagementPage: React.FC = () => {
  const [categories, setCategoriesState] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<Category | null>(null);

  const { setCategories } = useCategoryStore();

  const fetchCategories = async () => {
    try {
      setLoading(true);
      const res = await categoryService.getCategories();
      setCategoriesState(res.categories || []);
      setCategories(res.categories || []);
    } catch (err) {
      console.error('Failed to load categories', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCategories();
  }, []);

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this category? Video Service links will be unlinked.')) return;
    try {
      await categoryService.deleteCategory(id);
      fetchCategories();
    } catch (err) {
      alert('Failed to delete category');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Category Management</h1>
          <p className="text-xs text-slate-400">Redis Sentinel Cached Video Categories</p>
        </div>

        <Button
          variant="primary"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => {
            setEditingCategory(null);
            setIsModalOpen(true);
          }}
        >
          Add Category
        </Button>
      </div>

      {/* Category Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
        {categories.map((cat) => (
          <div key={cat.id} className="glass-panel rounded-3xl p-6 border border-white/10 space-y-4 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <FolderTree className="w-5 h-5 text-indigo-400" />
                <h3 className="font-bold text-base text-white">{cat.name}</h3>
              </div>
              <p className="text-xs text-slate-400 line-clamp-2">{cat.description || 'No description'}</p>
              <span className="inline-block text-[10px] font-mono text-indigo-300 bg-indigo-500/10 px-2 py-0.5 rounded-md">
                slug: {cat.slug}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-white/5">
              <button
                onClick={() => {
                  setEditingCategory(cat);
                  setIsModalOpen(true);
                }}
                className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <Edit3 className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleDelete(cat.id)}
                className="p-2 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <CategoryModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        categoryToEdit={editingCategory}
        onSuccess={fetchCategories}
      />
    </div>
  );
};
