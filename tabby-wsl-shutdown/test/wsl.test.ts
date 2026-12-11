import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { getDistroName, isWSL2FromOptions, isWSLCommand, parseDistroList } from '../src/wsl.ts'

describe('isWSLCommand', () => {
    it('matches wsl.exe paths case-insensitively', () => {
        assert.equal(isWSLCommand('C:\\Windows\\system32\\wsl.exe'), true)
        assert.equal(isWSLCommand('C:\\WINDOWS\\SYSTEM32\\WSL.EXE'), true)
        assert.equal(isWSLCommand('wsl.exe'), true)
        assert.equal(isWSLCommand('wsl'), true)
        assert.equal(isWSLCommand('"C:\\Windows\\system32\\wsl.exe"'), true)
    })

    it('does not match other shells', () => {
        assert.equal(isWSLCommand('C:\\Windows\\system32\\bash.exe'), false)
        assert.equal(isWSLCommand('C:\\Windows\\system32\\cmd.exe'), false)
        assert.equal(isWSLCommand('C:\\Program Files\\Git\\bin\\bash.exe'), false)
        assert.equal(isWSLCommand('powershell.exe'), false)
        assert.equal(isWSLCommand('wslproxy.exe'), false)
        assert.equal(isWSLCommand(undefined), false)
        assert.equal(isWSLCommand(null), false)
    })
})

describe('getDistroName', () => {
    it('reads -d and --distribution arguments', () => {
        assert.equal(getDistroName({ args: ['-d', 'Ubuntu-22.04'] }), 'Ubuntu-22.04')
        assert.equal(getDistroName({ args: ['--distribution', 'Debian'] }), 'Debian')
        assert.equal(getDistroName({ args: ['--distribution=Debian'] }), 'Debian')
        assert.equal(getDistroName({ args: ['-d=Debian'] }), 'Debian')
    })

    it('falls back to the fsBase distro', () => {
        assert.equal(getDistroName({ fsBase: '\\\\wsl$\\Ubuntu-18.04' }), 'Ubuntu-18.04')
        assert.equal(getDistroName({ args: ['--cd', '~'], fsBase: '\\\\wsl$\\kali-linux' }), 'kali-linux')
    })

    it('returns null without args or fsBase', () => {
        assert.equal(getDistroName({}), null)
        assert.equal(getDistroName({ args: ['--cd', '~'] }), null)
        assert.equal(getDistroName({ fsBase: 'C:\\some\\rootfs' }), null)
    })

    it('prefers explicit args over fsBase', () => {
        assert.equal(getDistroName({ args: ['-d', 'A'], fsBase: '\\\\wsl$\\B' }), 'A')
    })
})

describe('isWSL2FromOptions', () => {
    it('is true for wsl$ fsBase and false for rootfs paths', () => {
        assert.equal(isWSL2FromOptions({ fsBase: '\\\\wsl$\\Ubuntu' }), true)
        assert.equal(isWSL2FromOptions({ fsBase: 'C:\\Users\\x\\AppData\\...\\rootfs' }), false)
        assert.equal(isWSL2FromOptions({}), null)
        assert.equal(isWSL2FromOptions({ fsBase: null }), null)
    })
})

describe('parseDistroList', () => {
    it('parses wsl -l -v output with UTF-16 artifacts stripped', () => {
        const output = '\uFEFF  NAME            STATE           VERSION\n' +
            '* Ubuntu-22.04    Running         2\n' +
            '  Debian          Stopped         2\n' +
            '  legacy          Stopped         1\n'
        const list = parseDistroList(output)
        assert.equal(list.defaultDistro, 'Ubuntu-22.04')
        assert.equal(list.versions.get('Ubuntu-22.04'), 2)
        assert.equal(list.versions.get('Debian'), 2)
        assert.equal(list.versions.get('legacy'), 1)
        assert.equal(list.versions.size, 3)
    })

    it('parses UTF-16LE text decoded as utf16le (no NUL padding)', () => {
        const output = Buffer.from('* Ubuntu    Running     2\r\n  Docker     Stopped     2\r\n', 'utf16le').toString('utf16le')
        const list = parseDistroList(output)
        assert.equal(list.defaultDistro, 'Ubuntu')
        assert.equal(list.versions.get('Ubuntu'), 2)
        assert.equal(list.versions.get('Docker'), 2)
    })

    it('handles localized state columns and a missing default marker', () => {
        const output = '  Ubuntu    正在运行   2\n  Debian    已停止     2\n'
        const list = parseDistroList(output)
        assert.equal(list.defaultDistro, null)
        assert.equal(list.versions.get('Ubuntu'), 2)
        assert.equal(list.versions.get('Debian'), 2)
    })

    it('ignores unrelated lines', () => {
        const list = parseDistroList('garbage\n\nno trailing version 9\n')
        assert.equal(list.versions.size, 0)
        assert.equal(list.defaultDistro, null)
    })
})
