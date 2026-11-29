CREATE TABLE IF NOT EXISTS article_categories (
    article_id UUID NOT NULL
        REFERENCES articles(id) ON DELETE CASCADE,

    category_id UUID NOT NULL
        REFERENCES categories(id) ON DELETE CASCADE,

    PRIMARY KEY (article_id, category_id)
);

CREATE INDEX IF NOT EXISTS idx_article_categories_category_id
    ON article_categories(category_id);