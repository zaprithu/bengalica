const express = require("express");
const { Pool } = require("pg");

require("dotenv").config();
const session = require("express-session");
const pgSession = require("connect-pg-simple")(session);
const bcrypt = require("bcrypt");
const cors = require("cors");

const app = express();
const PORT = 3000;

// Create a connection pool to our db (hosted on Neon online)
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: {
        rejectUnauthorized: false
    }
});

// Middleware to read JSON request bodies
app.use(express.json());

// Frontend-backend communications
app.use(cors({
    origin: [
        "http://localhost:4321",
        "https://zaprithu.github.io"
    ],
    credentials: true
}));

// Trust Vercel's proxy so secure cookies work correctly
app.set("trust proxy", 1);

// Middleware to handle user sessions
app.use(session({
    store: new pgSession({
        pool: pool,
        tableName: "user_sessions",
        createTableIfMissing: true
    }),
    secret: process.env.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
        maxAge: 1000 * 60 * 60 * 24
    }
}));

// Middleware to check if the user is authenticated
function requireAuth(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({
            error: "Authentication required."
        });
    }

    next();
}

// Middleware to check whether the user has one of the required roles
function requireRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.session.userRole || !allowedRoles.includes(req.session.userRole)) {
            return res.status(403).json({
                error: "You do not have permission to perform this action."
            });
        }

        next();
    };
}

// Middleware to restrict an endpoint to administrators
const requireAdmin = [requireAuth, requireRole("admin")];

// Middleware to allow administrators and editors
const requireEditor = [requireAuth, requireRole("admin", "editor")];

// Test the database connection
app.get("/api/test-db", async (req, res) => {
    try {
        const result = await pool.query("SELECT NOW()");

        res.json({
            message: "Connected to Neon!",
            databaseTime: result.rows[0].now
        });

    } catch (error) {
        console.error("Database connection failed:", error.message);

        res.status(500).json({
            error: "Database connection failed"
        });
    }
});

app.post("/api/test", requireAuth, (req, res) => {
    const receivedData = req.body;

    console.log(receivedData);

    res.json({
        message: "Data received successfully!",
        data: receivedData
    });
});

// Category CRUD endpoints

app.post("/api/categories", ...requireAdmin, async (req, res) => {
    try {
        const { name, slug, description } = req.body;

        const result = await pool.query(
            `INSERT INTO categories (name, slug, description)
             VALUES ($1, $2, $3)
             RETURNING *`,
            [name, slug, description]
        );

        res.status(201).json(result.rows[0]);

    } catch (error) {
        console.error("Failed to create category:", error.message);

        if (error.code === "23505") {
            return res.status(409).json({
                error: "A category with that name or slug already exists."
            });
        }

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.get("/api/categories", ...requireEditor, async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM categories"
        );

        res.json({
            message: "Categories fetched successfully!",
            categories: result.rows
        });

    } catch (error) {
        console.error("Failed to fetch categories:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.get("/api/categories/:id", ...requireEditor, async (req, res) => {
    try {
        const categoryId = req.params.id;

        const result = await pool.query(
            "SELECT * FROM categories WHERE id = $1",
            [categoryId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Category not found"
            });
        }

        res.json({
            message: "Category fetched successfully!",
            category: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to fetch category:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.put("/api/categories/:id", ...requireAdmin, async (req, res) => {
    try {
        const categoryId = req.params.id;
        const { name, slug, description } = req.body;

        const result = await pool.query(
            `UPDATE categories
             SET name = $1,
                 slug = $2,
                 description = $3
             WHERE id = $4
             RETURNING *`,
            [name, slug, description, categoryId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Category not found"
            });
        }

        res.json({
            message: "Category updated successfully!",
            category: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to update category:", error.message);

        if (error.code === "23505") {
            return res.status(409).json({
                error: "A category with that name or slug already exists."
            });
        }

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.delete("/api/categories/:id", ...requireAdmin, async (req, res) => {
    try {
        const categoryId = req.params.id;

        const result = await pool.query(
            `DELETE FROM categories
             WHERE id = $1
             RETURNING *`,
            [categoryId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Category not found"
            });
        }

        res.json({
            message: "Category deleted successfully!",
            category: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to delete category:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

// Article CRUD endpoints

app.post("/api/articles", ...requireEditor, async (req, res) => {
    try {
        const {
            title,
            slug,
            excerpt,
            content,
            author_name,
            cover_image
        } = req.body;

        const result = await pool.query(
            `INSERT INTO articles
                (title, slug, excerpt, content, author_name,
                 created_by, cover_image)
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             RETURNING *`,
            [
                title,
                slug,
                excerpt,
                content,
                author_name,
                req.session.userId,
                cover_image
            ]
        );

        res.status(201).json({
            message: "Article created successfully!",
            article: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to create article:", error.message);

        if (error.code === "23505") {
            return res.status(409).json({
                error: "An article with that slug already exists."
            });
        }

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.get("/api/articles", ...requireEditor, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM articles
             ORDER BY created_at DESC`
        );

        res.json({
            message: "Articles fetched successfully!",
            articles: result.rows
        });

    } catch (error) {
        console.error("Failed to fetch articles:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.get("/api/articles/:id", ...requireEditor, async (req, res) => {
    try {
        const articleId = req.params.id;

        const result = await pool.query(
            "SELECT * FROM articles WHERE id = $1",
            [articleId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Article not found"
            });
        }

        res.json({
            message: "Article fetched successfully!",
            article: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to fetch article:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.put("/api/articles/:id", ...requireEditor, async (req, res) => {
    try {
        const articleId = req.params.id;

        const {
            title,
            slug,
            excerpt,
            content,
            author_name,
            cover_image
        } = req.body;

        const result = await pool.query(
            `UPDATE articles
             SET title = $1,
                 slug = $2,
                 excerpt = $3,
                 content = $4,
                 author_name = $5,
                 cover_image = $6,
                 updated_at = NOW()
             WHERE id = $7
             RETURNING *`,
            [
                title,
                slug,
                excerpt,
                content,
                author_name,
                cover_image,
                articleId
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Article not found"
            });
        }

        res.json({
            message: "Article updated successfully!",
            article: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to update article:", error.message);

        if (error.code === "23505") {
            return res.status(409).json({
                error: "An article with that slug already exists."
            });
        }

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.patch("/api/articles/:id/publish", ...requireEditor, async (req, res) => {
    try {
        const articleId = req.params.id;

        const result = await pool.query(
            `UPDATE articles
             SET status = 'published',
                 published_at = NOW(),
                 updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
            [articleId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Article not found"
            });
        }

        res.json({
            message: "Article published successfully!",
            article: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to publish article:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.delete("/api/articles/:id", ...requireEditor, async (req, res) => {
    try {
        const articleId = req.params.id;

        const result = await pool.query(
            `DELETE FROM articles
             WHERE id = $1
             RETURNING *`,
            [articleId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Article not found"
            });
        }

        res.json({
            message: "Article deleted successfully!",
            article: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to delete article:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

// Article category association CRUD endpoints

app.post("/api/articles/:id/categories", ...requireEditor, async (req, res) => {
    try {
        const articleId = req.params.id;
        const { categoryIds } = req.body;

        if (!Array.isArray(categoryIds)) {
            return res.status(400).json({
                error: "categoryIds must be an array."
            });
        }

        // Check that the article exists
        const article = await pool.query(
            "SELECT id FROM articles WHERE id = $1",
            [articleId]
        );

        if (article.rows.length === 0) {
            return res.status(404).json({
                error: "Article not found."
            });
        }

        // Check that all supplied categories exist
        const categories = await pool.query(
            "SELECT id FROM categories WHERE id = ANY($1::uuid[])",
            [categoryIds]
        );

        if (categories.rows.length !== new Set(categoryIds).size) {
            return res.status(400).json({
                error: "One or more category IDs are invalid."
            });
        }

        // Insert the associations
        const result = await pool.query(
            `INSERT INTO article_categories (article_id, category_id)
             SELECT $1, unnest($2::uuid[])
             ON CONFLICT DO NOTHING
             RETURNING *`,
            [articleId, [...new Set(categoryIds)]]
        );

        res.status(201).json({
            message: "Categories assigned successfully!",
            associations: result.rows
        });

    } catch (error) {
        console.error("Failed to assign categories:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

// Public article listing — no authentication required

app.get("/api/public/articles", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM articles
             WHERE status = 'published'
             ORDER BY published_at DESC`
        );

        res.json({
            message: "Published articles fetched successfully!",
            articles: result.rows
        });

    } catch (error) {
        console.error("Failed to fetch public articles:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

// Public categories assigned to a published article

app.get("/api/public/articles/:id/categories", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT c.*
             FROM article_categories ac
             JOIN categories c ON c.id = ac.category_id
             JOIN articles a ON a.id = ac.article_id
             WHERE ac.article_id = $1
               AND a.status = 'published'
             ORDER BY c.name ASC`,
            [req.params.id]
        );

        res.json({
            message: "Article categories fetched successfully!",
            categories: result.rows
        });

    } catch (error) {
        console.error("Failed to fetch public article categories:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.get("/api/articles/:id/categories", ...requireEditor, async (req, res) => {
    try {
        const articleId = req.params.id;

        const article = await pool.query(
            "SELECT id FROM articles WHERE id = $1",
            [articleId]
        );

        if (article.rows.length === 0) {
            return res.status(404).json({
                error: "Article not found."
            });
        }

        const result = await pool.query(
            `SELECT c.*
             FROM categories c
             JOIN article_categories ac
                 ON c.id = ac.category_id
             WHERE ac.article_id = $1
             ORDER BY c.name ASC`,
            [articleId]
        );

        res.json({
            message: "Categories fetched successfully!",
            categories: result.rows
        });

    } catch (error) {
        console.error("Failed to fetch article categories:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

app.put("/api/articles/:id/categories", ...requireEditor, async (req, res) => {
    const client = await pool.connect();

    try {
        const articleId = req.params.id;
        const { categoryIds } = req.body;

        if (!Array.isArray(categoryIds)) {
            return res.status(400).json({
                error: "categoryIds must be an array."
            });
        }

        const uniqueCategoryIds = [...new Set(categoryIds)];

        await client.query("BEGIN");

        // Check that the article exists
        const article = await client.query(
            "SELECT id FROM articles WHERE id = $1",
            [articleId]
        );

        if (article.rows.length === 0) {
            await client.query("ROLLBACK");

            return res.status(404).json({
                error: "Article not found."
            });
        }

        // Check that all categories exist
        const categories = await client.query(
            "SELECT id FROM categories WHERE id = ANY($1::uuid[])",
            [uniqueCategoryIds]
        );

        if (categories.rows.length !== uniqueCategoryIds.length) {
            await client.query("ROLLBACK");

            return res.status(400).json({
                error: "One or more category IDs are invalid."
            });
        }

        // Remove the existing associations
        await client.query(
            "DELETE FROM article_categories WHERE article_id = $1",
            [articleId]
        );

        // Insert the new associations
        const result = await client.query(
            `INSERT INTO article_categories (article_id, category_id)
             SELECT $1, unnest($2::uuid[])
             RETURNING *`,
            [articleId, uniqueCategoryIds]
        );

        await client.query("COMMIT");

        res.json({
            message: "Article categories replaced successfully!",
            associations: result.rows
        });

    } catch (error) {
        await client.query("ROLLBACK");

        console.error("Failed to replace article categories:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });

    } finally {
        client.release();
    }
});

app.delete("/api/articles/:id/categories/:categoryId", ...requireEditor, async (req, res) => {
    try {
        const articleId = req.params.id;
        const categoryId = req.params.categoryId;

        const result = await pool.query(
            `DELETE FROM article_categories
             WHERE article_id = $1
             AND category_id = $2
             RETURNING *`,
            [articleId, categoryId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Article-category association not found."
            });
        }

        res.json({
            message: "Category removed from article successfully!",
            association: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to remove category:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

// User authentication endpoints

// Return the currently authenticated user's account information
app.get("/api/auth/me", requireAuth, async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT id, user_name, email, role
             FROM profiles
             WHERE id = $1`,
            [req.session.userId]
        );

        if (result.rows.length === 0) {
            return req.session.destroy(() => {
                res.clearCookie("connect.sid");
                res.status(401).json({
                    error: "User account no longer exists."
                });
            });
        }

        res.json({
            message: "Authenticated user fetched successfully!",
            user: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to fetch authenticated user:", error.message);

        res.status(500).json({
            error: "Internal server error."
        });
    }
});

// Log out the current user and destroy their session
app.post("/api/auth/logout", requireAuth, (req, res) => {
    req.session.destroy((error) => {
        if (error) {
            console.error("Logout failed:", error.message);

            return res.status(500).json({
                error: "Failed to log out."
            });
        }

        res.clearCookie("connect.sid", {
            httpOnly: true,
            sameSite: process.env.NODE_ENV === "production" ? "none" : "lax",
            secure: process.env.NODE_ENV === "production"
        });

        res.json({
            message: "Logout successful!"
        });
    });
});

app.post("/api/auth/login", async (req, res) => {
    try {
        const { identifier, password } = req.body;

        if (!identifier || !password) {
            return res.status(400).json({
                error: "Username/email and password are required."
            });
        }

        // Find the account by username or email
        const result = await pool.query(
            `SELECT id, user_name, email, role, password_hash
             FROM profiles
             WHERE user_name = $1 OR email = $1`,
            [identifier]
        );

        const user = result.rows[0];

        // Verify credentials
        if (!user || !user.password_hash) {
            return res.status(401).json({
                error: "Invalid username/email or password."
            });
        }

        const passwordMatches = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!passwordMatches) {
            return res.status(401).json({
                error: "Invalid username/email or password."
            });
        }

        // Create a fresh session after successful authentication
        req.session.regenerate((error) => {
            if (error) {
                console.error("Session creation failed:", error.message);

                return res.status(500).json({
                    error: "Failed to create session."
                });
            }

            req.session.userId = user.id;
            req.session.userRole = user.role;

            req.session.save((error) => {
                if (error) {
                    console.error("Session save failed:", error.message);

                    return res.status(500).json({
                        error: "Failed to save session."
                    });
                }

                res.json({
                    message: "Login successful!",
                    user: {
                        id: user.id,
                        user_name: user.user_name,
                        email: user.email,
                        role: user.role
                    }
                });
            });
        });

    } catch (error) {
        console.error("Login failed:", error.message);

        res.status(500).json({
            error: "Internal server error."
        });
    }
});

// Public categories
app.get("/api/public/categories", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT * FROM categories
             ORDER BY name ASC`
        );

        res.json({
            message: "Categories fetched successfully!",
            categories: result.rows
        });

    } catch (error) {
        console.error("Failed to fetch public categories:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

// Public single article — published articles only
app.get("/api/public/articles/:id", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT *
             FROM articles
             WHERE id = $1
               AND status = 'published'`,
            [req.params.id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                error: "Article not found."
            });
        }

        res.json({
            message: "Article fetched successfully!",
            article: result.rows[0]
        });

    } catch (error) {
        console.error("Failed to fetch public article:", error.message);

        res.status(500).json({
            error: "Internal server error"
        });
    }
});

// Start the server when running locally
if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Bengalica API running on port ${PORT}`);
    });
}

// Export Express app for Vercel
module.exports = app;