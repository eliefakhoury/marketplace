import React from 'react';
import { Link } from 'wouter';

export default function Footer() {
  return (
    <footer className="bg-[#1f1f1f] text-gray-100 py-8 sm:py-12 mt-auto">
      <div className="container mx-auto px-4 grid grid-cols-1 md:grid-cols-4 gap-6 sm:gap-8">
        <div>
          <Link href="/" className="flex items-center gap-1 font-bold text-2xl tracking-tight mb-4">
            <span className="text-gray-100">Auto</span>
            <span className="text-accent">Moto</span>
          </Link>
          <p className="text-gray-400 text-sm">
            La première marketplace automobile d'Afrique de l'Ouest. Achetez et vendez vos véhicules en toute sécurité.
          </p>
        </div>
        
        <div>
          <h3 className="font-bold text-lg mb-4">Parcourir</h3>
          <ul className="space-y-2 text-sm text-gray-400">
            <li><Link href="/listings?vehicleType=car" className="hover:text-accent transition-colors">Voitures</Link></li>
            <li><Link href="/listings?vehicleType=motorcycle" className="hover:text-accent transition-colors">Motos</Link></li>
            <li><Link href="/listings?vehicleType=truck" className="hover:text-accent transition-colors">Camions</Link></li>
            <li><Link href="/dealers" className="hover:text-accent transition-colors">Concessionnaires</Link></li>
            <li><Link href="/cherche" className="hover:text-accent transition-colors">Je cherche un véhicule</Link></li>
          </ul>
        </div>
        
        <div>
          <h3 className="font-bold text-lg mb-4">À propos</h3>
          <ul className="space-y-2 text-sm text-gray-400">
            <li><a href="#" className="hover:text-accent transition-colors">Qui sommes-nous</a></li>
            <li><a href="#" className="hover:text-accent transition-colors">Contact</a></li>
            <li><a href="#" className="hover:text-accent transition-colors">Conditions générales</a></li>
            <li><a href="#" className="hover:text-accent transition-colors">Confidentialité</a></li>
          </ul>
        </div>
        
        <div>
          <h3 className="font-bold text-lg mb-4">Vendre</h3>
          <ul className="space-y-2 text-sm text-gray-400">
            <li><Link href="/sell" className="hover:text-accent transition-colors">Déposer une annonce</Link></li>
            <li><Link href="/dealer/register" className="hover:text-accent transition-colors">Devenir vendeur pro</Link></li>
            <li><a href="#" className="hover:text-accent transition-colors">Tarifs</a></li>
          </ul>
        </div>
      </div>
      <div className="container mx-auto px-4 mt-8 sm:mt-12 pt-6 sm:pt-8 border-t border-gray-700 text-center text-sm text-gray-500">
        &copy; {new Date().getFullYear()} AutoMoto. Tous droits réservés.
      </div>
    </footer>
  );
}
