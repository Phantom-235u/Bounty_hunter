import { describe, expect, it } from "vitest";
import {
    classifyStack,
    type ClassifyInput,
    type StackTagConfig,
} from "./classify.ts";

function makeInput(overrides: Partial<ClassifyInput> = {}): ClassifyInput {
    return {
        languages: [],
        filePaths: [],
        packageDependencies: [],
        issueTitle: "General task",
        issueBody: null,
        ...overrides,
    };
}

describe("classifyStack", () => {
    it("tags a full MERN repo and reports every matched part", () => {
        const result = classifyStack(
            makeInput({
                languages: ["TypeScript"],
                filePaths: ["package.json"],
                packageDependencies: ["mongoose", "express", "react"],
            })
        );

        expect(result.tags).toEqual(["MERN"]);
        expect(result.details.MERN).toEqual([
            "MongoDB",
            "Express",
            "React",
            "Node.js",
        ]);
    });

    it("tags partial MERN repos and shows only the parts found", () => {
        const result = classifyStack(
            makeInput({
                languages: ["JavaScript"],
                filePaths: ["package.json"],
                packageDependencies: ["react", "react-dom"],
            })
        );

        expect(result.tags).toEqual(["MERN"]);
        expect(result.details.MERN).toEqual(["React", "Node.js"]);
    });

    it("tags Python from dependency files and language", () => {
        const result = classifyStack(
            makeInput({
                languages: ["Python"],
                filePaths: ["pyproject.toml"],
            })
        );

        expect(result.tags).toEqual(["Python"]);
        expect(result.details).toEqual({});
    });

    it("tags C++ safely without regex bugs from '+' characters", () => {
        const result = classifyStack(
            makeInput({
                languages: ["C++"],
                filePaths: ["CMakeLists.txt"],
                issueTitle: "Fix C++ build warning in engine.hpp",
            })
        );

        expect(result.tags).toEqual(["C++"]);
    });

    it("narrows a multi-stack repo to the stack named in the issue", () => {
        const result = classifyStack(
            makeInput({
                languages: ["TypeScript", "Python"],
                filePaths: ["package.json", "pyproject.toml"],
                packageDependencies: ["react", "express"],
                issueTitle: "Fix URL validation in agents.py",
            })
        );

        expect(result.tags).toEqual(["Python"]);
        expect(result.details).toEqual({});
    });

    it("keeps all repo tags when a multi-stack issue names no specific stack", () => {
        const result = classifyStack(
            makeInput({
                languages: ["TypeScript", "Python"],
                filePaths: ["package.json", "requirements.txt"],
                packageDependencies: ["react"],
                issueTitle: "Improve documentation",
            })
        );

        expect(result.tags).toEqual(["MERN", "Python"]);
    });

    it("does not false-match '.py' inside words like 'happy'", () => {
        const result = classifyStack(
            makeInput({
                languages: ["Ruby"],
                issueTitle: "Make error messages happy and clear",
            })
        );

        expect(result.tags).toEqual(["Other"]);
    });

    it("supports adding a new stack tag purely through config", () => {
        const customConfig: StackTagConfig = {
            Rust: {
                languages: ["Rust"],
                files: ["Cargo.toml"],
                extensions: [".rs"],
                keywords: ["rust", "cargo"],
            },
        };

        const result = classifyStack(
            makeInput({
                languages: ["Rust"],
                filePaths: ["Cargo.toml"],
            }),
            customConfig
        );

        expect(result.tags).toEqual(["Rust"]);
    });
});